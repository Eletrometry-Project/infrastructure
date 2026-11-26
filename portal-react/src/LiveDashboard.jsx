import React,{useEffect,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,Tooltip,CartesianGrid} from 'recharts';
import {Box,Card,Bars,ReadingsComparison} from './ConsoleBoards.jsx';

const palette=['#2e6196','#b57818','#7655a1'];
const levels=['Atenção','Moderado','Crítico'];
const fmt=(v,d=1)=>v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:d});
const measure=(v,u)=>v==null?'Sem leitura':fmt(v)+' '+u;
const date=t=>new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const clock=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const stateNames={'-2':'Cobertura parcial de regras','-1':'Sem dados recentes',0:'Dentro dos limites',1:'Atenção',2:'Moderado',3:'Crítico'};
const statusClass=s=>({'Crítico':'critical','Moderado':'moderate','Atenção':'attention','Normal':'normal'}[s]||'unknown');
const duration=hours=>hours==null?'Sem medição':hours*3600<60?fmt(hours*3600,0)+' s':hours<1?fmt(hours*60)+' min':fmt(hours)+' h';
const sum=(rows,key)=>rows.reduce((acc,row)=>acc+Number(row[key]??0),0);

function Trace({title,rows,fields,unit,start,end,bucket,monthly=false}){
  const [hidden,setHidden]=useState([]);
  const data=[];
  for(const row of rows){
    if(row.time==null||fields.every(f=>row[f]==null))continue;
    const time=Number(row.time)*1000;
    if(data.length&&!monthly&&time-data.at(-1).time>bucket*1500)data.push({time:time-bucket*1000});
    data.push({...row,time});
  }
  const formatTime=monthly?t=>new Date(t).toLocaleDateString('pt-BR',{month:'short',year:'2-digit',timeZone:'UTC'}):end-start>86400000?t=>date(t):clock;
  return <Box title={title}><div className="traceControls">{fields.map((f,i)=><button key={f} aria-pressed={!hidden.includes(f)} onClick={()=>setHidden(hidden.includes(f)?hidden.filter(k=>k!==f):[...hidden,f])}><i style={{background:palette[i%3]}}/>{f}</button>)}</div>
    {data.length?<div className="traceChart"><ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{top:10,right:12,bottom:4,left:0}}>
      <CartesianGrid stroke="#dae2e4" strokeDasharray="3 4"/><XAxis type="number" scale="time" dataKey="time" domain={monthly?['dataMin','dataMax']:[start,end]} tickFormatter={formatTime} minTickGap={48}/>
      <YAxis width={55} unit={unit} tickFormatter={v=>fmt(v,1)} domain={['auto','auto']}/><Tooltip labelFormatter={formatTime} formatter={(v,n)=>[measure(v,unit),n]}/>
      {fields.map((f,i)=><Line key={f} dataKey={f} hide={hidden.includes(f)} isAnimationActive={false} stroke={palette[i%3]} dot={monthly||data.length<4} strokeWidth={2} strokeDasharray={f==='Projecao'?'5 4':undefined} connectNulls={false}/>)}
    </LineChart></ResponsiveContainer></div>:<Empty>Sem medições para este gráfico no período.</Empty>}</Box>
}
function Empty({children}){return <p className="quietState">{children}</p>}
function CabinList({rows,go,manager=false}){
  return <Box title={manager?'Mapa das cabines':'Visão das cabines'}><div className={'cabinAtlas '+(manager?'plantAtlas':'stationAtlas')}>{rows.map(r=><button key={r.Cabine} onClick={()=>go(r.Cabine)}>
    <span className="cabinTitle"><strong>{r.Cabine.replace('cabine-','Cabine ')}</strong><span className={'statePill '+statusClass(r.Situacao)}>{r.Situacao}</span></span>
    {r.Situacao==='Sem dados recentes'&&<small>Últimos valores recebidos</small>}
    {manager?<span className="plantReading">{measure(r.Corrente,'A')} · {measure(r.Temperatura,'°C')}</span>:['A','B','C'].map((f,i)=><span key={f} className="phaseReading"><b>Fase {'RST'[i]}</b><span>{measure(r['corrente_'+f],'A')}</span><span>{measure(r['temperatura_'+f],'°C')}</span></span>)}
    <small>{r.Proximo_passo} ↗</small>
  </button>)}</div></Box>
}
function Events({rows,go}){
  const [filter,setFilter]=useState(''),[search,setSearch]=useState('');
  const visible=rows.filter(r=>r.Confirmado&&(!filter||r.Nivel===filter)&&[r.Regra,r.Tipo,r.Cabine,r.Fase].join(' ').toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  return <Box title="Confirmações por regra e fase"><label className="logFilter">Buscar <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Regra, cabine ou fase"/></label><label className="logFilter">Gravidade <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todas</option>{levels.map(l=><option key={l}>{l}</option>)}</select></label>
    {visible.length?<div className="eventScroll"><table><thead><tr>{['Confirmação','Nível','Regra','Fase','Valor máximo'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map((r,i)=><tr key={i}><td>{date(r.Confirmado)}</td><td><span className={'statePill '+statusClass(r.Nivel)}>{r.Nivel}</span></td><td>{r.Regra||r.Alerta||r.Tipo}{go&&r.Cabine&&<button onClick={()=>go(r.Cabine)}>{r.Cabine} ↗</button>}</td><td>{r.Fase}</td><td>{measure(r.Maximo??r.Valor,r.Unidade)}</td></tr>)}</tbody></table></div>:<Empty>Nenhuma confirmação neste recorte.</Empty>}</Box>
}
function Fleet({d,manager,go}){
  const rows=d.priority,missing=rows.filter(r=>r.Situacao==='Sem dados recentes').length,summary=d.overview?.[0];
  return <><div className="metricRow">
    <Card title="Confirmações críticas no período" value={manager?sum(d.byType,'Critico'):fmt(summary?.alertas_criticos,0)}/>
    {manager?<><Card title="Condição da planta" value={d.plant[0]?.Estado}/><Card title="Exposição somada das cabines" value={duration(d.hours[0]?.valor)}/></>:
      <><Card title="Cabine prioritária por confirmações" value={summary?.cabine_critica||'Sem confirmações'}/><Card title="Grandeza mais frequente" value={summary?.tipo_problema||'Sem confirmações'}/></>}
    <Card title="Cabines com leitura recente" value={(rows.length-missing)+' / '+rows.length} note={missing?missing+' sem leitura recente':undefined}/></div>
    {manager?<><div className="protoTriple"><Box title="Confirmações por nível e tipo">{d.byType.length?d.byType.map(r=><div key={r.Tipo}><b>{r.Tipo}</b><Bars items={['Atencao','Moderado','Critico'].map((k,i)=>[levels[i],Number(r[k]),['#c58b15','#d27b33','#bd4950'][i]])}/></div>):<Empty>Sem confirmações no período.</Empty>}</Box>
      <Box title="Cabines com mais confirmações">{d.ranking.length?<Bars items={d.ranking.map(r=>[r.Cabine,Number(r.Eventos)])}/>:<Empty>Nenhuma regra confirmada.</Empty>}</Box>
      <Box title="Exposição confirmada por cabine">{d.exposure.length?<Bars items={d.exposure.map(r=>[r.Cabine,Number(r.Horas)*60])} unit="min"/>:<Empty>Sem intervalo de exposição confirmado.</Empty>}</Box></div><CabinList rows={rows} go={go} manager/></>:
      <><div className="protoColumns overviewSplit"><CabinList rows={rows} go={go}/><section className="alertColumn"><div className="metricRow"><Card title="Cabines com confirmações" value={measure(summary?.pct_ocorrencias,'%')}/><Card title="Com duas ou mais confirmações" value={measure(summary?.pct_reincidencia,'%')}/></div><Events rows={d.overview} go={go}/></section></div><ReadingsComparison rows={rows.filter(r=>r.Situacao!=='Sem dados recentes')}/></>}
  </>
}
function Detail({d,board,history,sensor,setSensor,phase,setPhase}){
  const r=d.detail?.[0]||{},counts=d.counts?.[0]||{},props={start:board.start,end:board.end,bucket:board.bucket};
  return <>{history?<div className="metricRow">{[['Confirmações','total'],['Críticas','criticos'],['Moderadas','moderados'],['Em atenção','atencao']].map(([label,k])=><Card key={k} title={label} value={fmt(counts[k],0)} note={k==='total'?fmt(counts.dias_observados,0)+' dias com leituras válidas':undefined}/>)}<Card title="Exposição confirmada" value={duration(d.hours[0]?.Horas)}/></div>:
    <><div className="metricRow"><Card title="Última leitura da cabine" value={stateNames[r.estado]||'Sem leitura'}/><Card title="Maior temperatura entre fases" value={measure(r.temperatura,'°C')}/><Card title="Maior corrente entre fases" value={measure(r.corrente,'A')}/><Card title="Desequilíbrio entre fases" value={measure(r.desequilibrio,'%')}/></div>
    <div className="metricRow"><Card title="Tempo acima da referência" value={measure(r.tempo_desvio,'s')}/><Card title="Margem para 90 °C" value={measure(r.margem,'°C')}/><Card title="Variação térmica" value={measure(r.taxa,'°C/min')}/></div>
    <Box title="Sensor selecionado"><div className="traceControls"><label>Grandeza <select value={sensor} onChange={e=>setSensor(e.target.value)}><option value="temperatura">Temperatura</option><option value="corrente">Corrente</option></select></label><label>Fase <select value={phase} onChange={e=>setPhase(e.target.value)}>{['A','B','C'].map((f,i)=><option key={f} value={f}>{'RST'[i]} ({f})</option>)}</select></label></div>
    <div className="metricRow"><Card title="Comunicação" value={r.sensor_estado||'Sem leitura'}/><Card title="Última medição" value={measure(r.sensor_valor,sensor==='corrente'?'A':'°C')}/><Card title="Idade da leitura" value={measure(r.sensor_idade,'s')}/></div></Box></>}
    <div className="protoColumns">{[['temperature','Temperatura','°C'],['current','Corrente','A']].map(([k,t,u])=><Trace key={k} title={t+' por fase'} rows={d[k]} fields={['Fase R','Fase S','Fase T']} unit={u} {...props}/>)}</div>
    {history?<Events rows={d.events}/>:<Trace title="Carregamento da cabine" rows={d.load} fields={['Carregamento','Padrão calculado']} unit="A" {...props}/>}
    <details className="activeRules"><summary>Regras da cabine · {board.policy}</summary>{board.rules.map(rule=><p key={rule.name}><strong>{rule.name}</strong> · {rule.metric.toLowerCase()} {rule.operator} {rule.threshold} {rule.unit==='C'?'°C':'A'} · fase {rule.phase.toLowerCase()} · {rule.duration} s · lacuna máxima {rule.gap} s</p>)}</details></>
}
function Trends({d,board}){
  const props={start:board.start,end:board.end,bucket:board.bucket,monthly:true,fields:['Historico','Projecao']};
  return <><div className="metricRow">{[['amps','Corrente média','A'],['temp','Temperatura média','°C']].map(([k,t,u])=><Card key={k} title={t} value={measure(d[k][0]?.Atual,u)} note={d[k][0]?.Variacao_percentual==null?'Sem período anterior para comparação':fmt(d[k][0].Variacao_percentual)+'% sobre o período anterior'}/>)}
    <Card title="Exposição confirmada" value={duration(d.exposure[0]?.Horas)}/><Card title="Cobertura da projeção" value={d.coverage[0]?.Estado||'Histórico insuficiente'}/></div>
    <div className="protoColumns"><Trace title="Confirmações mensais" unit="" rows={d.alerts} {...props}/><Trace title="Corrente média mensal" unit="A" rows={d.current} {...props}/></div>
    <div className="protoColumns"><Box title="Confirmações previstas por nível">{d.forecast.some(r=>r.Critico!=null)?d.forecast.map(r=><div key={r.Mes}><b>{r.Mes}</b><Bars items={['Atencao','Moderado','Critico'].map((k,i)=>[levels[i],Number(r[k])])}/></div>):<Empty>Aguardando três meses com pelo menos 20 dias observados em cada mês.</Empty>}</Box>
    <Box title="Probabilidade estimada em 90 dias">{d.probability.some(r=>r.Probabilidade_percentual!=null)?<Bars items={d.probability.filter(r=>r.Probabilidade_percentual!=null).map(r=>[r.Tipo,Number(r.Probabilidade_percentual)])} unit="%"/>:<Empty>Aguardando 60 dias de leituras para estimar probabilidades.</Empty>}</Box></div></>
}
export function LiveDashboard({view,cab,range,go}){
  const [revision,refresh]=useState(0),[result,setResult]=useState(null);
  const [sensor,setSensor]=useState('temperatura'),[phase,setPhase]=useState('A');
  const key=[view,cab.id,range,sensor,phase,revision].join('/');
  useEffect(()=>{
    const ctrl=new AbortController();
    let timer;
    const realtime=['10m','1h'].includes(range)&&['analista','investigar','gestor'].includes(view);
    const query=new URLSearchParams({range,cab:cab.id,sensor,phase});
    async function load(){
      try{
        const res=await fetch('/portal-api/boards/'+view+'?'+query,{signal:ctrl.signal,credentials:'same-origin'});
        const body=await res.json();
        if(!res.ok)throw Error(body.error||'Falha ao ler o laboratório.');
        if(!ctrl.signal.aborted)setResult({key,board:body});
      }catch(e){if(!ctrl.signal.aborted)setResult({key,error:e.message})}
      if(realtime&&!ctrl.signal.aborted)timer=setTimeout(load,30000);
    }
    load();
    return ()=>{clearTimeout(timer);ctrl.abort()};
  },[key]);
  const board=result?.key===key&&result.board;
  return <div className={'protoBoard board-'+view}><div className="dataLine"><span>{board?'Consultado às '+clock(board.end)+' · ELT '+board.policy:'Telemetria do laboratório'}</span><button onClick={()=>refresh(n=>n+1)}>Atualizar</button></div>
    {!board?<p role="status" className="quietState">{result?.key===key?result.error:'Consultando as leituras…'}</p>:['analista','gestor'].includes(view)?<Fleet d={board.data} manager={view==='gestor'} go={go}/>:view==='tendencias'?<Trends d={board.data} board={board}/>:<Detail d={board.data} board={board} history={view==='historico'} {...{sensor,setSensor,phase,setPhase}}/>}</div>
}
