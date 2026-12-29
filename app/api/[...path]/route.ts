import {NextRequest, NextResponse} from 'next/server'
import {createHash, timingSafeEqual} from 'node:crypto'
import {service} from '../../../server/inference/runtime'
import {packet, sessionId} from '../../../server/validation/input.js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const cookie = 'catchon-access'
const digest = (value: string) => createHash('sha256').update(value).digest()
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}
})

const counters = new Map<string, {until: number, count: number}>()
function limited(key: string, cap: number) {
  const now = Date.now()
  let window = counters.get(key)
  if (!window || window.until <= now) {
    window = {until: now + 60000, count: 0}
    counters.set(key, window)
  }
  return ++window.count > cap
}

async function readBody(request: NextRequest, max: number) {
  if (Number(request.headers.get('content-length')) > max) throw new RangeError()
  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (reader) {
    const {done, value} = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      await reader.cancel()
      throw new RangeError()
    }
    chunks.push(value)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function handle(request: NextRequest) {
  const path = request.nextUrl.pathname
  const host = request.headers.get('host')
  const origin = request.headers.get('origin')
  const target = process.env.CATCHON_ORIGIN || 'http://' + host
  const local = /^127\.0\.0\.1:\d+$/.test(host || '') && target.startsWith('http://127.0.0.1:')
  const code = process.env.CATCHON_ACCESS_CODE
  const ticket = code ? digest('session:' + code).toString('hex') : ''
  if ((!local && (!code || !target.startsWith('https://'))) ||
      host !== new URL(target).host || (origin && origin !== target) ||
      (request.method !== 'GET' && !origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({error: 'Same origin required.'}, 403)
  }
  if (request.method === 'POST' && request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return json({error:'Expected JSON.'}, 415)
  }
  if (path === '/api/login' && request.method === 'POST') {
    if (!code || limited('login', 10)) return json({error:'Login unavailable. Try again later.'}, 429)
    const body = await readBody(request, 1024)
    if (typeof body?.code !== 'string' || !timingSafeEqual(digest(body.code), digest(code))) {
      return json({error:'Incorrect access code.'}, 401)
    }
    const response = json({authorized:true})
    response.cookies.set(cookie, ticket, {
      httpOnly:true, secure:target.startsWith('https:'), sameSite:'strict', path:'/api', maxAge:28800
    })
    return response
  }
  if (code && !timingSafeEqual(digest(request.cookies.get(cookie)?.value || ''), digest(ticket))) {
    return json({error:'Studio access required.'}, 401)
  }
  if (limited('api', 120)) return json({error:'Too many requests.',retryMs:60000},429)
  const {engine, sessions, ready} = service()
  const diagnostics = () => ({providerStatus: engine.providerStatus(), ledger: engine.ledger})
  if (path === '/api/status' && request.method === 'GET') return json({ready,...diagnostics()})
  const session = path.split('/')[3]
  if (path === '/api/session/' + session && sessionId(session)) {
    if (request.method === 'DELETE') return json({cleared:true,...sessions.clear(session)})
    if (request.method === 'GET') {
      const lesson = sessions.snapshot(session)
      return lesson ? json({lesson}) : json({error:'Session unavailable.'},404)
    }
  }
  if (path !== '/api/extract' || request.method !== 'POST') return json({error:'Unknown endpoint.'},404)
  if (limited('extract', 30)) return json({error:'Too many requests.',retryMs:60000},429)
  const input = packet(await readBody(request, 9000000))
  if (!input) return json({error:'Invalid lesson content.'},400)
  if (!ready) return json({error:'No inference provider configured.'},503)
  const logs: unknown[] = []
  try {
    const receipt = await sessions.analyze(input, logs, AbortSignal.any([request.signal,AbortSignal.timeout(85000)]))
    return json({...receipt,logs,...diagnostics()})
  } catch (error) {
    const failure = error as {statusCode?:number, retryMs?:number, message:string}
    const safe = failure.statusCode || failure.retryMs || failure.message?.startsWith('Session budget')
    return json({error:safe ? failure.message : 'Lesson analysis unavailable. Check Diagnostics.',
      retryMs:failure.retryMs,logs,...diagnostics()},failure.statusCode || 503)
  }
}

async function route(request: NextRequest) {
  try { return await handle(request) }
  catch (error) {
    if (error instanceof RangeError) return json({error:'Media too large.'},413)
    if (error instanceof SyntaxError) return json({error:'Invalid JSON.'},400)
    return json({error:'Studio configuration unavailable.'},503)
  }
}

export {route as GET, route as POST, route as DELETE}
