export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

const delimiters=[
 ['$$','$$',true],['\\\\[','\\\\]',true],['\\\\(','\\\\)',false],['\\[','\\]',true],['\\(','\\)',false],['$','$',false]
];
const environments=/^\\begin\{(align\*?|aligned|gather\*?|gathered|equation\*?|[pbBVv]?matrix|cases)\}[\s\S]*?\\end\{\1\}/;
const bareCommand=/^\\(?:frac|dfrac|tfrac|sqrt|hat|widehat|bar|overline|vec|tilde|dot|ddot|mathbf|mathbb|mathcal|mathrm|operatorname|alpha|beta|gamma|Gamma|delta|Delta|theta|Theta|lambda|Lambda|mu|pi|Pi|sigma|Sigma|omega|Omega|zeta|eta|rho|tau|phi|Phi|epsilon|varepsilon|infty|otimes|times|sum|prod|int|partial|nabla)(?![a-zA-Z])/;

function bareExpression(source){
 const match=bareCommand.exec(source);
 if(!match)return '';
 let end=match[0].length;
 while(source[end]==='{'){
  let depth=1,cursor=end+1;
  for(;cursor<source.length&&depth;cursor++){
   if(source[cursor]==='{')depth++;
   if(source[cursor]==='}')depth--;
  }
  if(depth)return '';
  end=cursor;
 }
 return source.slice(0,end);
}

function closingDelimiter(source,delimiter,start){
 let index=start;
 while((index=source.indexOf(delimiter,index))!==-1){
  if(index===0||source[index-1]!=='\\')return index;
  index+=delimiter.length;
 }
 return -1;
}

export function createRichRenderer(Marked,katex){
 function math(value,displayMode=false){
  let source=String(value??'').trim();
  for(const [left,right] of delimiters){
   if(source.length>left.length+right.length&&source.startsWith(left)&&source.endsWith(right)){
    source=source.slice(left.length,-right.length);
    break;
   }
  }
  try{
   return katex.renderToString(source,{displayMode,trust:false,strict:'ignore',throwOnError:true,maxExpand:150,maxSize:12});
  }catch{
   return '<code class="math-fallback" title="Math could not be rendered">'+escapeHtml(source)+'</code>';
  }
 }
 function mathToken(source,block){
  const environment=environments.exec(source);
  if(environment){
   const latex=/^\\begin\{(?:[pbBVv]?matrix|cases|aligned|gathered)\}/.test(environment[0])?environment[0]:
    environment[0].replace(/\\(begin|end)\{(?:align\*?|gather\*?)\}/g,'\\$1{aligned}').replace(/\\(?:begin|end)\{equation\*?\}/g,'');
   return {raw:environment[0],latex,display:true};
  }
  for(const [left,right,display] of delimiters){
   if(!source.startsWith(left)||block&&!display||left==='$'&&/^\$[\s$]/.test(source))continue;
   const end=closingDelimiter(source,right,left.length);
   if(end<=left.length)continue;
   const latex=source.slice(left.length,end);
   if(!display&&latex.includes('\n')||left==='$'&&/\s$/.test(latex))continue;
   return {raw:source.slice(0,end+right.length),latex,display};
  }
  if(!block){
   const latex=bareExpression(source);
   if(latex.length)return {raw:latex,latex,display:false};
  }
 }
 const extensions=[true,false].map(block=>{
  const name=block?'displayMath':'inlineMath';
  return {
   name,level:block?'block':'inline',
   start(source){const index=source.search(/\$|\\/);return index<0?undefined:index;},
   tokenizer(source){
    const match=mathToken(source,block);
    if(match)return {type:name,...match};
   },
   renderer(token){return math(token.latex,token.display);}
  };
 });
 const markdown=new Marked({extensions,gfm:true,renderer:{
  html({text}){return escapeHtml(text);},
  link({tokens}){return this.parser.parseInline(tokens);},
  image({text}){return escapeHtml(text);}
 }});
 return {
  math,
  block(value){try{return markdown.parse(String(value??''));}catch{return escapeHtml(value);}},
  inline(value){try{return markdown.parseInline(String(value??''));}catch{return escapeHtml(value);}}
 };
}
