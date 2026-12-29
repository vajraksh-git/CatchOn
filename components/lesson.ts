export type Concept = {
  id:string; name:string; definition:string; equation:string; explained:boolean;
  sources:number[]; prerequisites:string[]
}
export type Fact = {kind:string; value:string; id:number}
export type Card = Fact & {observation:number; time:number; why:string}
export type Lesson = {
  session:string; current:string; topic:{name:string}|null; subtopic:string;
  pending:{topic:{name:string}}|null; updated?:number; nodes:Concept[];
  board?:string; connection?:string; step?:string; uncertainty:string;
  contextCards?:Card[]; sample?:number;
  timeline:{time:number; id:number; topic:{name:string}; classification:string; subtopic:string}[];
  observations:{id:number; time:number; step:string; uncertainty:string}[]
}
export type StudioState = {
  lesson:Lesson; status:string; quality:string; live:boolean; busy:boolean;
  resetting:boolean; authorized:boolean; locked:boolean; board:string;
  diagnostics:string[]; ready:boolean|null
}
