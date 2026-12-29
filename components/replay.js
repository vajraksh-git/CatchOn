import {createLesson,integrateObservation} from '../server/memory/lesson.js'
import {retrieveEvidence} from '../server/memory/memory.js'

const topic={id:'recurrence',name:'Integration by parts',anchors:['integral','recurrence']}
const pages=[
 {id:'definition',title:'Define the sequence',equation:String.raw`A_n=\int x^n e^x\,dx`,
  definition:'Each term is an antiderivative indexed by the power of x.',prerequisites:[]},
 {id:'substitution',title:'Choose the factors',equation:String.raw`u=x^n,\quad dv=e^x\,dx`,
  definition:'Differentiate the power and integrate the exponential.',prerequisites:['definition']},
 {id:'recurrence',title:'Reduce the exponent',equation:String.raw`A_n=x^n e^x-nA_{n-1}`,
  definition:'The remaining integral has the same form with the exponent reduced by one.',prerequisites:['substitution','definition']}
]

export function replay(session,page){
 let state=createLesson(session);
 for(const [i,item] of pages.slice(0,page).entries()){
  const observation={topic,headings:[],definitions:[],notation:[],equations:[{latex:item.equation,source:'board'}],
   assumptions:i===0?['Use a consistent choice of integration constants.']:[]};
  const earlier=retrieveEvidence(state.memory,observation,topic.id,state.nodes);
  const contextCards=i===2?earlier.filter(source=>source.id===1).map(source=>({
   ...source.facts.find(fact=>fact.kind==='equation'),observation:source.id,time:source.time,
   why:'The definition on page 1 identifies the remaining integral as the preceding term.'
  })):[];
  const update={decision:'update',current:item.id,observation,contextCards,
   progress:{topic,classification:i?'derivation_step':'new_concept',confidence:1,subtopic:item.title},
   nodes:[{...item,name:item.title,explained:true,sources:[i+1]}],
   connection:i===2?'Integration by parts leaves the integral of the exponential times the derivative of the power.':''};
  state=integrateObservation(state,update,{text:'',modalities:['board']});
 }
 return {...state,sample:page};
}
