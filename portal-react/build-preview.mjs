/** Builds a standalone analyst preview from six synthetic API responses. */
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const [input,output,view]=process.argv.slice(2);
if(!input||!output)throw Error('Uso: node build-preview.mjs amostras.json previa.html');
const records=JSON.parse(await readFile(input,'utf8'));
const boards={};
for(const sensor of ['temperatura','corrente'])for(const phase of ['A','B','C']){
  const key=sensor+phase;
  if(records[key]?.view!=='investigar'||records[key].includesScenario!==true)throw Error('Amostra de teste ausente: '+key);
  boards[key]=records[key];
}
if(view==='tendencias')boards.tendencias=records.tendencias;
const here=fileURLToPath(new URL('.',import.meta.url));
const entry=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Detail,Trends} from './src/LiveDashboard.jsx';
import './src/style.css';import './src/console.css';import './src/night.css';
function Preview(){
 const [sensor,setSensor]=useState('temperatura'),[phase,setPhase]=useState('A');
 const trend=examples.tendencias;
 const board=trend||examples[sensor+phase];
 return <div className="workspace instrument" style={{display:'block'}}><div className="desk"><main>
 <div className="consoleHeading"><h1>{trend?'Tendências e projeções':'Investigação da cabine'}</h1></div>
 <p className="previewNote">Prévia offline · {trend?'180 dias':'10 minutos'} de telemetria simulada · leitura congelada</p>
 <div className="protoBoard">{trend?<Trends board={board} d={board.data}/>:<Detail board={board} d={board.data} {...{sensor,setSensor,phase,setPhase}}/>}</div>
 </main></div></div>
}
createRoot(document.getElementById('root')).render(<Preview/>);
`;
const result=await build({stdin:{contents:entry,resolveDir:here,loader:'jsx'},outfile:'preview.js',bundle:true,write:false,minify:true,
 define:{'process.env.NODE_ENV':'"production"',examples:JSON.stringify(boards)}});
const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
const css=result.outputFiles.find(f=>f.path.endsWith('.css')).text;
await writeFile(output,`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Eletrometry · Prévia de métricas</title><style>${css}.previewNote{margin:14px 0;color:#b3c8d3;font-size:.9rem}</style><div id="root"></div><script>${js}</script></html>`);
