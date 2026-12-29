import Studio from '../components/Studio'

export default async function Page({searchParams}: {searchParams: Promise<{projector?:string}>}) {
  const params = await searchParams
  return <Studio projector={'projector' in params}/>
}
