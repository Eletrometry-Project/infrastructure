import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {views,target,cabins,periods} from './data.js';
import './style.css';
import './console.css';
import './night.css';
import './layout.css';
import {ConsoleShell,CircuitMark} from './Navigation.jsx';
import {Boards} from './ConsoleBoards.jsx';
import {LiveDashboard} from './LiveDashboard.jsx';
import {allowed} from '../policy.mjs';
const icons={rail:'M3 4h18v16H3z M9 4v16',home:'m3 11 9-8 9 8 M6 10v10h12V10',bolt:'M13 2 4 14h7l-1 8 10-13h-7z',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',pulse:'M2 13h5l3-9 4 16 3-9 2 2h3',arrow:'M4 12h15m-6-6 6 6-6 6',chart:'M3 3v17h18M6 15l5-6 4 3 6-7',history:'M4 9a8 8 0 1 1 0 7M4 3v6h6m2-2v5l4 2',menu:'M3 6h18M3 12h18M3 18h18',ext:'M13 4h7v7m0-7-10 10m0-9H4v15h15v-6',layers:'m2 8 10-5 10 5-10 5z M2 13l10 5 10-5M2 17l10 5 10-5',cross:'M5 5l14 14M19 5 5 19'};
function I({n,size=19}){return <svg width={size} height={size} viewBox="0 0 24 24" fill={n==='bolt'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[n]}/></svg>}
function Logo(){return <a href="#/" className="logo"><span><I n="bolt"/></span>Eletrometry</a>}
function route(){const [path,search='']=location.hash.slice(1).split('?');return {page:(path||'/').split('/')[1]||'home',params:new URLSearchParams(search)}}
function useRoute(){const [r,set]=useState(route);useEffect(()=>{const fn=()=>{set(route());window.scrollTo(0,0)};addEventListener('hashchange',fn);return()=>removeEventListener('hashchange',fn)},[]);return r}
const url=(v,c='cabine-002',t='10m',live)=>'#/'+v+'?'+new URLSearchParams({cab:c,tempo:t,...(live===undefined?{}:{fonte:live?'laboratorio':'demo'})});
const services = [
  ['pulse', 'Monitoramento', 'Acompanhe corrente e temperatura das fases e localize desvios na cabine.', 'investigar'],
  ['grid', 'Gestão da planta', 'Compare as cabines por alertas e tempo de exposição ao risco.', 'gestor'],
  ['chart', 'Análise histórica', 'Investigue quando os eventos começaram e como as leituras evoluíram.', 'historico']
];
function Landing({open,home}){
  const servicesRef=React.useRef(null);
  function showServices(event){
    event.preventDefault();
    servicesRef.current.focus({preventScroll:true});
    servicesRef.current.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  return <div className="portalHome">
    <header><Logo/><nav aria-label="Navegação principal"><a href="#servicos" onClick={showServices}>Serviços</a><a href={home}>Dashboards</a><button onClick={()=>open('contact')}>Fale conosco</button></nav>
      <div className="auth"><button onClick={()=>open('login')}>Login</button><button className="outline" onClick={()=>open('register')}>Registre-se <I n="arrow" size={15}/></button></div>
    </header>
    <main className="landing">
      <section className="hero" aria-labelledby="home-title">
        <div className="heroCopy"><div className="eyebrow"><i/> Telemetria industrial</div>
          <h1 id="home-title">Conheça o pulso<br/>da sua <em>operação.</em></h1>
          <p>Corrente, temperatura e alertas das suas cabines elétricas em uma visão clara. Descubra onde agir, da planta até cada fase.</p>
          <div className="actions"><a className="primary" href={home}>Explorar dashboards <I n="arrow"/></a><button className="soft" onClick={()=>open('contact')}>Fale conosco</button></div>
        </div>
        <figure className="blueprint"><img src="./cabine.svg" alt="Diagrama de uma cabine elétrica com sensores, fases e carga"/><figcaption>Cabine trifásica</figcaption></figure>
      </section>
      <section className="services" id="servicos" ref={servicesRef} tabIndex={-1} aria-labelledby="services-title">
        <h2 id="services-title">Da medição à decisão.</h2>
        <div className="serviceGrid">{services.map(([icon,title,desc,page])=><a key={page} href={url(page)}>
          <div><I n={icon}/><I n="arrow" size={18}/></div><h3>{title}</h3><p>{desc}</p>
        </a>)}</div>
      </section>
    </main><footer><Logo/><span>Monitoramento de cabines elétricas</span></footer>
  </div>
}
async function api(path,body){const r=await fetch('/portal-api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Serviço disponível na instalação do portal.');let d=await r.json();if(!r.ok)throw Error(d.error||'Serviço indisponível.');return d}
function Workspace({r,person,aws,connected,telemetry,base,connect,open}){
 const view=views[r.page]?r.page:'analista',def=views[view];

 const range=periods.find(p=>p[0]===r.params.get('tempo'))?.[0]||(view==='tendencias'?'180d':'10m');
 const live=r.params.has('fonte')?r.params.get('fonte')==='laboratorio':aws||telemetry;
 const options=live?Array.from({length:12},(_,i)=>{const num=String(i+1).padStart(3,'0');return {id:'cabine-'+num,label:'Cabine '+num+' · '+['Produção','Utilidades','Refrigeração','Apoio'][Math.floor(i/3)]}}):cabins;
 const cab=options.find(c=>c.id===r.params.get('cab'))||options[1];
 const to=(v,c=cab.id,t=v==='tendencias'&&v!==view?'180d':range,l=live)=>url(v,c,t,l);
 const go=c=>{location.hash=to(def.role==='Gestor'?'historico':'investigar',c)};
 const fleet=['gestor','analista'].includes(view);
 const grafana=target(view,cab.id,range);
 return <ConsoleShell {...{view,person,to,open}} Icon={I}>
 <section className="consoleHeading"><div><h1>{def.title}</h1></div><CircuitMark/></section>
 <div className="toolbar"><label>Fonte<select value={live?'live':'demo'} onChange={e=>location.hash=to(view,cab.id,range,e.target.value==='live')}><option value="demo">Demonstração</option><option value="live" disabled={!telemetry}>Telemetria do laboratório</option></select></label>
 <label>Período<select value={range} onChange={e=>location.hash=to(view,cab.id,e.target.value)}>{periods.map(p=><option key={p[0]} value={p[0]}>{p[1]}</option>)}</select></label>
 <label>{fleet?'Investigar cabine':'Cabine'}<select value={fleet?'':cab.id} onChange={e=>fleet?go(e.target.value):location.hash=to(view,e.target.value)}><option value="" disabled>Selecionar</option>{options.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
 {connected||base?<a className="link" href={base+grafana} target="_blank" rel="noreferrer">Grafana operacional ↗</a>:!aws&&<button onClick={()=>connect(()=>{})}>Conectar Grafana</button>}</div>
 <div className="source"><i className={live?'live':''}/>{live?'Telemetria · MySQL':'Demonstração · cenário ilustrativo de três cabines'}</div>
 {live?<LiveDashboard key={view+cab.id} {...{view,cab,range,go}}/>:<Boards key={view+cab.id} v={view} {...{cab,range,go}}/>}</ConsoleShell>
}
function Modal({type,close,person,setPerson,local,hosted,onBase,home}){let [msg,message]=useState(''),[done,setDone]=useState(false),[busy,setBusy]=useState(false);let ref=React.useRef(null);useEffect(()=>{let last=document.activeElement;ref.current.showModal();return()=>last?.focus()},[]);let title={login:'Entrar no portal',register:'Criar meu perfil',contact:'Fale conosco',connect:'Conectar ao Grafana',account:'Meu perfil'}[type];
async function submit(e){e.preventDefault();let d=Object.fromEntries(new FormData(e.target));setBusy(true);message('');try{if(type==='connect'){let u=new URL(d.url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('Informe a URL do Grafana, sem credenciais.');if(location.protocol==='https:'&&u.protocol==='http:')throw Error('Para este laboratório HTTP, use o portal local incluído no ZIP. Esta página HTTPS exige um Grafana HTTPS.');onBase(u.href.replace(/\/$/,''));close();return}
if(type==='contact'){if(local){let o=await api('contact',d);message('Solicitação registrada no portal. Protocolo '+o.id+'.')}else{const blob=new Blob([d.name+' <'+d.email+'>\n\n'+d.message],{type:'text/plain;charset=utf-8'});let u=URL.createObjectURL(blob);let a=document.createElement('a');a.href=u;a.download='contato-eletrometry.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);message('Mensagem exportada para você encaminhar à equipe.')}setDone(true);return}
let who=(await api(type,d)).user;setPerson(who);close();location.hash=url(who.role==='Gestor'?'gestor':'analista');
}catch(err){message(err.message)}finally{setBusy(false)}}
return <dialog ref={ref} onCancel={close}><div className="modalHeader"><div className="eyebrow"><i/> ELETROMETRY</div><button onClick={close} aria-label="Fechar"><I n="cross"/></button></div><h2>{title}</h2>{type==='account'?<><p>{person?.name} · {person?.role}</p><button className="primary" onClick={async()=>{try{await api('logout',{});setPerson(null);close();location.hash='/'}catch(e){message(e.message)}}}>Sair do portal</button><p>{msg}</p></>:<form onSubmit={submit}>{type==='connect'?<><p>Use o endereço de uma instância com incorporação habilitada e uma sessão de leitor ativa.</p><label>Endereço do Grafana<input required name="url" type="url" placeholder="https://grafana.empresa.com"/></label></>:type==='contact'?<><p>{local?'Envie uma mensagem à equipe que administra este portal.':'Prepare uma mensagem para a equipe. Nesta demonstração, você baixa o texto para encaminhar.'}</p><label>Nome<input name="name" required maxLength="80"/></label><label>E-mail<input type="email" name="email" required maxLength="160"/></label><label>Como podemos ajudar?<textarea name="message" required maxLength="2500"/></label></>:<>{hosted&&<p>Use a identidade autenticada neste site privado para acessar seu perfil.</p>}{type==='register'&&<><label>Nome de exibição<input required name="name" maxLength="80"/></label><p>O acesso de gestor é concedido pela administração.</p></>}{!hosted&&<><label>E-mail<input required name="email" type="email" maxLength="160"/></label><label>Senha<input type="password" name="password" autoComplete={type==='login'?'current-password':'new-password'} minLength={type==='register'?10:1} required maxLength="128"/></label></>}</>}{msg&&<p role="status" className="feedback">{msg}</p>}{!done&&<button disabled={busy} className="primary">{busy?'Aguarde…':{login:'Entrar',register:'Criar perfil',connect:'Abrir laboratório',contact:local?'Enviar mensagem':'Baixar mensagem'}[type]} <I n="arrow"/></button>}</form>}</dialog>}
function AccessGate({r,person,open,children}){
 const [grant,setGrant]=useState(''),[error,setError]=useState('');
 const key=person?[person.email,person.role,r.page].join('|'):'';
 useEffect(()=>{let ok=true;setGrant('');setError('');
  if(person&&allowed(person.role,r.page))api('view/'+r.page).then(()=>ok&&setGrant(key)).catch(e=>ok&&setError(e.message));
  return()=>{ok=false}
 },[key]);
 if(person&&allowed(person.role,r.page)&&grant===key)return children;
 return <main className="accessGate"><Logo/><section><small>PORTAL DE MONITORAMENTO</small><h2>{!person?'Entre para ver as dashboards':!allowed(person.role,r.page)?'Visão exclusiva do gestor':error?'Acesso indisponível':'Conferindo acesso…'}</h2>{!person?<><p>Acesse sua conta ou conclua o cadastro para abrir sua área de trabalho.</p><div className="actions"><button className="primary" onClick={()=>open('login')}>Login</button><button className="soft" onClick={()=>open('register')}>Registre-se</button></div></>:<><p>{error||(!allowed(person.role,r.page)?'Seu perfil tem acesso ao resumo operacional e à investigação das cabines.':'')}</p><a className="link" href={url('analista')}>Resumo do analista</a></>}</section><a href="#/">← Página inicial</a></main>
}
function App(){const r=useRoute();const [type,open]=useState(''),[config,setConfig]=useState(null),[person,setPerson]=useState(null),[base,setBase]=useState(''),[failed,setFailed]=useState(false);const next=React.useRef(null);
 useEffect(()=>{api('config').then(c=>{setConfig(c);setPerson(c.user)}).catch(()=>setFailed(true))},[]);
 function connect(cb){next.current=cb;open('connect')}
 const home=url(person?.role==='Gestor'?'gestor':'analista');
 return <>{views[r.page]?<AccessGate {...{r,person,open}}><Workspace {...{r,person,connected:!!config?.grafana,aws:!!config?.aws,telemetry:!!config?.telemetry,base,connect,open}}/></AccessGate>:<Landing {...{open,home}}/>}{type&&(failed?<dialog open><p>O serviço de contas está indisponível.</p><button onClick={()=>open('')}>Fechar</button></dialog>:config&&<Modal key={type} {...{type,person,setPerson,local:true,hosted:config.hosted,home}} close={()=>open('')} onBase={v=>{setBase(v);next.current?.()}}/>)}</>
}
createRoot(document.getElementById('root')).render(<App/>);
