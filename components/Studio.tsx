'use client'

import {useEffect, useRef, useState} from 'react'
import {LessonView, History} from './LessonView'
import {useClassroom} from '../hooks/useClassroom'
import type {StudioState} from './lesson'

function Capture() {
  return <section className="capture" id="capture">
    <div className="sources">
      <button data-mic>Enable teacher microphone</button>
      <button data-camera>Preview board camera</button>
      <meter hidden min="0" max=".2" defaultValue="0" aria-label="Microphone activity"/>
    </div>
    <div className="frame live-preview" hidden><video muted autoPlay playsInline/><i hidden/></div>
    <small className="crop-help" hidden>Frame only the board. Drag to select a smaller area.</small>
    <label className="consent"><input type="checkbox" data-authorize/> I’m authorized to capture the teacher and send teacher audio or board-only images. Keep students out of the frame and audio.</label>
    <p className="capture-status" role="status"/>
  </section>
}

function ImportMedia() {
  return <div id="import-media">
    <div className="imports">
      <label>Board photo <input type="file" data-photo accept="image/*"/></label>
      <label>Teacher recording <input type="file" data-recording accept="audio/*"/></label>
    </div>
    <audio controls hidden/>
    <div className="frame import-preview" hidden><img alt="Board photograph"/><i hidden/></div>
    <label className="consent" hidden><input type="checkbox"/> I’m authorized to send this cropped board photo or teacher recording.</label>
    <p className="capture-status" role="status"/>
  </div>
}

function Login({onSuccess}:{onSuccess:()=>void}) {
  const [error,setError]=useState('')
  return <form onSubmit={async event=>{
    event.preventDefault()
    const form = event.currentTarget
    const code = new FormData(form).get('code')
    try {
      const response = await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code}),signal:AbortSignal.timeout(8000)})
      if (response.ok) {form.reset(); onSuccess()}
      else setError((await response.json()).error)
    } catch {setError('Could not reach the studio.')}
  }}>
    <label>Studio access code <input name="code" type="password" required autoComplete="current-password"/></label>
    <button>Unlock studio</button>
    <p role="status">{error}</p>
  </form>
}

export default function Studio({projector}:{projector:boolean}) {
  const root = useRef<HTMLElement>(null)
  const [state,setState] = useState<StudioState>()
  const actions = useClassroom(root,projector,setState)
  useEffect(()=>{if(projector)document.title='CatchOn Projector'},[projector])
  const sample = state?.lesson.sample
  const disabled = !state || state.ready===null || state.resetting || state.busy || state.live
  return <main ref={root} id="app" className={projector?'projector':''}>
    <header>
      <div className="brand"><img src="/catchon.svg" alt="" width="46" height="46"/>
        <div><h1>CatchOn</h1><p className="brand-tagline">Miss a moment, not the whole lesson.</p></div>
      </div>
      {!projector && <a href="/?projector" target="_blank" rel="noopener">Open projector ↗</a>}
    </header>
    {!projector && <section id="controls" aria-label="CatchOn classroom session">
      {state?.locked && !sample && <Login onSuccess={()=>actions.current?.refresh()}/>}
      <div hidden={!!sample||state?.locked}>
        <Capture/>
        <div className="session-buttons">
          <button className="primary" id="run" disabled={!state||state.ready===null||state.resetting||(!state.live&&state.busy)}
            onClick={()=>actions.current?.toggle()}>{state?.live?'End session':'Start classroom session'}</button>
          <button id="reset" disabled={state?.resetting} onClick={()=>actions.current?.reset()}>New session</button>
          {!state?.lesson.observations.length && <button disabled={disabled} onClick={()=>actions.current?.sample(1)}>Sample lecture replay</button>}
        </div>
        {state?.live && <p id="live-indicator">{state.authorized?'Live capture active':'Capture paused · confirm authorization'}</p>}
        <p id="status" role="status">{state?.busy?'Understanding the lesson…':state?.status}</p>
        <p id="quality">{state?.quality}</p>
      </div>
      {state?.locked && !sample && <button onClick={()=>actions.current?.sample(1)}>Sample lecture replay</button>}
      {sample && <div className="session-buttons">
        <button disabled={sample===1} onClick={()=>actions.current?.sample(sample-1)}>Previous page</button>
        <button className="primary" disabled={sample===3} onClick={()=>actions.current?.sample(sample+1)}>Next page</button>
        <button onClick={()=>actions.current?.reset()}>Exit replay</button>
      </div>}
    </section>}
    {state && <LessonView state={state} projector={projector}/>}
    {!projector && <>
      <details id="import" hidden={!!sample||state?.live||state?.locked}>
        <summary>Import lesson material</summary>
        <ImportMedia/>
        <textarea id="notes" aria-label="Optional lecture context" maxLength={8000} rows={2} placeholder="Add lecture notes or a transcript excerpt…"/>
        <button id="analyze" disabled={disabled} onClick={()=>actions.current?.importLesson()}>Analyze import</button>
      </details>
      {state && <History lesson={state.lesson}/>}
      <details id="diagnostics" hidden={!!sample||!state?.diagnostics.length}>
        <summary>Diagnostics</summary>
        <ul id="attempts">{state?.diagnostics.map((text,i)=><li key={i}>{text}</li>)}</ul>
        {state?.board && <figure id="board-payload"><img src={state.board} alt="Exact board crop submitted for analysis"/><figcaption>Last board crop submitted for analysis</figcaption></figure>}
      </details>
    </>}
  </main>
}
