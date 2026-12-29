import {Marked} from 'marked'
import katex from 'katex'
import {recover} from '../server/memory/engine.js'
import {memoryEntry} from '../server/memory/memory.js'
import {createRichRenderer} from './rich.js'
import type {Concept, Fact, Lesson, StudioState} from './lesson'

const rich = createRichRenderer(Marked, katex)
const labels: Record<string,string> = {
  continuation:'Continuing',new_concept:'New concept',derivation_step:'Derivation step',
  revisit:'Revisited concept',new_example:'New example',topic_change:'New topic'
}
const time = (value:number) => new Date(value).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})

function Text({value,inline=false}:{value?:string;inline?:boolean}) {
  const html = {__html: inline ? rich.inline(value) : rich.block(value)}
  return inline ? <span dangerouslySetInnerHTML={html}/> : <div className="rich" dangerouslySetInnerHTML={html}/>
}

function Equation({value}:{value:string}) {
  return <div className="equation" dangerouslySetInnerHTML={{__html:rich.math(value,true)}}/>
}

function Detail({fact}:{fact:Fact}) {
  return fact.kind==='equation' ? <Equation value={fact.value}/> : <Text value={fact.value}/>
}

function Requirements({nodes,lesson}:{nodes:Concept[]; lesson:Lesson}) {
  if (!nodes.length) return null
  return <ul>{nodes.map(node=>{
    const source = lesson.observations.find(item=>node.sources.includes(item.id))
    return <li key={node.id}>
      <strong><Text value={node.name} inline/></strong>
      {source && <small>Page {source.id} · {time(source.time)}</small>}
      <Text value={node.definition}/>
      {node.equation && <Equation value={node.equation}/>}
    </li>
  })}</ul>
}

export function LessonView({state,projector}:{state:StudioState; projector:boolean}) {
  const {lesson,busy,live,status} = state
  const current = lesson.pending ? null : lesson.nodes.find(node=>node.id===lesson.current)
  const requirements: Concept[] = current ? recover(lesson.nodes,lesson.current,90) : []
  const cards = lesson.contextCards || []
  const heading = lesson.pending ? 'Checking a possible topic change' : lesson.topic?.name || 'Waiting for the lecture'
  const activity = lesson.sample ? 'Sample lecture replay · Prepared responses · Page '+lesson.sample+' of 3'
    : busy ? 'Understanding the lesson…' : live ? status || 'Live analysis active' : status || 'Ready for lesson content'
  return <div className="lesson-layout">
    <div id="context" aria-label="CatchOn lesson context" aria-live="polite">
      <section className="answer current-topic">
        <p className="eyebrow">Current topic</p>
        <h2><Text inline value={heading}/></h2>
        {lesson.pending && <p>Checking the new material on <Text inline value={lesson.pending.topic.name}/>…</p>}
        {current && <h3><Text inline value={lesson.subtopic||current.name}/></h3>}
        {(projector||lesson.sample) && <p className={lesson.sample?'sample':'activity'}>{activity}</p>}
        {lesson.updated && !lesson.pending && <p className="update">Updated {time(lesson.updated)}</p>}
      </section>
      {current && <>
        <section className="answer">
          <h2>What’s happening now</h2>
          {lesson.board && <Text value={lesson.board}/>}
          {current.equation && <Equation value={current.equation}/>}
          <Text value={current.definition}/>
        </section>
        {(cards.length>0 || requirements.length>0) && <section className="answer">
          <h2>What you need to know</h2>
          {cards.length>0 && <ul>{cards.map(card=><li key={card.observation+'-'+card.id}>
            <small>Earlier in the lesson · Page {card.observation} · {time(card.time)}</small>
            <Detail fact={card}/><Text value={card.why}/>
          </li>)}</ul>}
          {!cards.length && <Requirements nodes={requirements.filter(n=>n.explained)} lesson={lesson}/>}
          {requirements.some(n=>!n.explained) && <><h3>Supporting knowledge</h3>
            <Requirements nodes={requirements.filter(n=>!n.explained)} lesson={lesson}/></>}
        </section>}
        {(lesson.connection||lesson.step) && <section className="answer">
          <h2>How it connects</h2>
          {lesson.connection && <Text value={lesson.connection}/>}
          {lesson.step && <><small>Inferred reasoning</small><Text value={lesson.step}/></>}
        </section>}
      </>}
      {lesson.uncertainty && <details className="uncertainty"><summary>Lesson notes</summary><Text value={lesson.uncertainty}/></details>}
    </div>
    {(!projector||lesson.timeline.length>0) && <section className="timeline">
      <h2>Lesson progression</h2>
      <ol id="timeline">{lesson.timeline.length ? lesson.timeline.slice(projector?-4:-14).reverse().map(event=>
        <li key={event.id}><time>{time(event.time)}</time><strong><Text inline value={event.topic.name}/></strong>
          <span><Text inline value={[labels[event.classification],event.subtopic].filter(Boolean).join(' · ')}/></span>
        </li>) : <li>Topics appear as the lesson progresses.</li>}</ol>
    </section>}
  </div>
}

export function History({lesson}:{lesson:Lesson}) {
  return <details id="lecture-history"><summary>Lesson history</summary>
    <div id="history">{lesson.observations.length ? lesson.observations.slice().reverse().map(observation=>{
      const entry = memoryEntry(observation)
      if (!entry) return null
      return <section className="answer" key={entry.id}>
        <h3>Page {entry.id} · {time(entry.time)}</h3>
        <Text value={entry.heading}/>
        {entry.facts.map((fact:Fact)=><Detail key={fact.id} fact={fact}/>)}
        {observation.step && <><small>Inferred reasoning</small><Text value={observation.step}/></>}
        {observation.uncertainty && <Text value={observation.uncertainty}/>}
      </section>
    }) : <p>No lesson content captured yet.</p>}</div>
  </details>
}
