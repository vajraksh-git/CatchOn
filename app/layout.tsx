import type {Metadata} from 'next'
import 'katex/dist/katex.min.css'
import './style.css'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.CATCHON_ORIGIN || 'http://127.0.0.1:4173'),
  title: 'CatchOn',
  description: 'Miss a moment, not the whole lesson. Follow the current topic and recover earlier classroom explanations.',
  icons: {icon: '/catchon.svg'},
  openGraph: {title:'CatchOn — Miss a moment, not the whole lesson.',images:['/catchon-social.png']}
}

export default function Layout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>
}
