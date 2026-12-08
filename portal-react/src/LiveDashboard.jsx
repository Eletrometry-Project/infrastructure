import React,{useEffect,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,Tooltip,CartesianGrid} from 'recharts';
import {Box,Card,Bars,ReadingsComparison} from './ConsoleBoards.jsx';

const palette=['#4adad0','#ffbe72','#b29bff'];
const levels=['Atenção','Moderado','Crítico'];
const fmt=(v,d=1)=>v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:d});
const measure=(v,u)=>v==null?'Sem leitura':fmt(v)+' '+u;
const date=t=>new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const clock=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const stateNames={'-2':'Cobertura parcial de regras','-1':'Sem dados recentes',0:'Dentro dos limites',1:'Atenção',2:'Moderado',3:'Crítico'};
const statusClass=s=>({'Crítico':'critical','Moderado':'moderate','Atenção':'attention','Normal':'normal','Dentro dos limites':'normal'}[s]||'unknown');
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
      <CartesianGrid stroke="#334959" vertical={false} strokeDasharray="3 4"/><XAxis stroke="#adc2d1" type="number" scale="time" dataKey="time" domain={monthly?['dataMin','dataMax']:[start,end]} tickFormatter={formatTime} minTickGap={48}/>
      <YAxis stroke="#adc2d1" width={59} unit={unit} tickFormatter={v=>fmt(v,1)} domain={['auto','auto']}/><Tooltip contentStyle={{background:"#112232",border:"1px solid #39556a",borderRadius:8,color:"#edf7ff"}} labelFormatter={formatTime} formatter={(v,n)=>[measure(v,unit),n]}/>
      {fields.map((f,i)=><Line key={f} dataKey={f} hide={hidden.includes(f)} isAnimationActive={false} stroke={palette[i%3]} dot={({cx,cy,index})=>{
        const isolated=data[index-1]?.[f]==null&&data[index+1]?.[f]==null;
        if(!Number.isFinite(cx)||!Number.isFinite(cy)||(!monthly&&!isolated&&data.length>=4))return null;
        return <circle key={index} cx={cx} cy={cy} r={2.6} fill={palette[i%3]}/>;
      }} strokeWidth={2} strokeDasharray={['Projecao','Referência'].includes(f)?'5 4':undefined} connectNulls={false}/>)}
    </LineChart></ResponsiveContainer></div>:<Empty>Sem medições para este gráfico no período.</Empty>}</Box>
}
function Empty({children}){return <p className="quietState">{children}</p>}
function CabinList({rows,go,manager=false}){
  return <Box title={manager?'Mapa das cabines':'Visão das cabines'}><div className={'cabinAtlas '+(manager?'plantAtlas':'stationAtlas')}>{rows.map(r=><button key={r.Cabine} data-level={statusClass(r.Situacao)} onClick={()=>go(r.Cabine)}>
    <span className="cabinTitle"><strong>{r.Cabine.replace('cabine-','Cabine ')}</strong><span className={'statePill '+statusClass(r.Situacao)}>{r.Situacao}</span></span>
    {r.Situacao==='Sem dados recentes'&&<small>Últimos valores recebidos</small>}
    {manager?<span className="plantReading">{measure(r.Corrente,'A')} · {measure(r.Temperatura,'°C')}</span>:['A','B','C'].map((f,i)=><span key={f} className="phaseReading"><b>Fase {'RST'[i]}</b><span>{measure(r['corrente_'+f],'A')}</span><span>{measure(r['temperatura_'+f],'°C')}</span></span>)}
    <small>{r.Setor} · {r.Proximo_passo} ↗</small>
  </button>)}</div></Box>
}
function Events({rows,go,episodes=false}){
  const [filter,setFilter]=useState(''),[search,setSearch]=useState('');
  const visible=rows.filter(r=>r.Confirmado&&(!filter||r.Nivel===filter)&&[r.Regra,r.Tipo,r.Cabine,r.Fase].join(' ').toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  return <Box title={episodes?"Histórico de episódios":"Confirmações por regra e fase"}><label className="logFilter">Buscar <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder={episodes?"Grandeza ou fase":"Regra, cabine ou fase"}/></label><label className="logFilter">Gravidade <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todas</option>{levels.map(l=><option key={l}>{l}</option>)}</select></label>
    {visible.length?<div className="eventScroll"><table><thead><tr>{[...(episodes?['Início observado']:[]),'Confirmação','Nível',episodes?'Grandeza':'Regra','Fase','Valor máximo',...(episodes?['Última leitura']:[])].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map((r,i)=><tr key={i}>{episodes&&<td>{date(r.Inicio_observado)}</td>}<td>{date(r.Confirmado)}</td><td><span className={'statePill '+statusClass(r.Nivel)}>{r.Nivel}</span></td><td>{r.Regra||r.Alerta||r.Tipo}{go&&r.Cabine&&<button onClick={()=>go(r.Cabine)}>{r.Cabine} ↗</button>}</td><td>{r.Fase}</td><td>{measure(r.Maximo??r.Valor,r.Unidade)}</td>{episodes&&<td>{date(r.Ultima_leitura)}</td>}</tr>)}</tbody></table></div>:<Empty>Nenhuma confirmação neste recorte.</Empty>}</Box>
}
function Fleet({d,manager,go}){
  const rows=d.priority,missing=rows.filter(r=>r.Situacao==='Sem dados recentes').length,summary=d.overview?.[0];
  return <><div className="metricRow">
    <Card title="Episódios críticos no período" value={manager?sum(d.byType,'Critico'):fmt(summary?.alertas_criticos,0)}/>
    {manager?<><Card title="Condição da planta" value={d.plant[0]?.Estado}/><Card title="Exposição somada das cabines" value={duration(d.hours[0]?.valor)}/></>:
      <><Card title="Cabine mais crítica" note="Maior tempo crítico acumulado por fase" value={summary?.cabine_critica||'Sem confirmações'}/><Card title="Grandeza mais frequente" value={summary?.tipo_problema||'Sem confirmações'}/></>}
    <Card title={manager?"Total de cabines monitoradas":"Cabines com leitura recente"} value={manager?rows.length:(rows.length-missing)+' / '+rows.length} note={manager?(rows.length-missing)+' com leitura recente · '+missing+' sem leitura recente':missing?missing+' sem leitura recente':undefined}/></div>
    {manager?<><div className="protoTriple"><Box title="Episódios por nível e tipo">{d.byType.length?d.byType.map(r=><div key={r.Tipo}><b>{r.Tipo}</b><Bars items={['Atencao','Moderado','Critico'].map((k,i)=>[levels[i],Number(r[k]),['#c58b15','#d27b33','#bd4950'][i]])}/></div>):<Empty>Sem confirmações no período.</Empty>}</Box>
      <Box title="Cabines com mais episódios">{d.ranking.length?<Bars items={d.ranking.map(r=>[r.Cabine,Number(r.Eventos)])}/>:<Empty>Nenhuma regra confirmada.</Empty>}</Box>
      <Box title="Exposição confirmada por cabine">{d.exposure.length?<Bars items={d.exposure.map(r=>[r.Cabine,Number(r.Horas)*60])} unit="min"/>:<Empty>Sem intervalo de exposição confirmado.</Empty>}</Box></div><CabinList rows={rows} go={go} manager/></>:
      <><div className="protoColumns overviewSplit"><CabinList rows={rows} go={go}/><section className="alertColumn"><div className="metricRow"><Card title="Cabines com episódios" value={measure(summary?.pct_ocorrencias,'%')}/><Card title="Com dois ou mais episódios" value={measure(summary?.pct_reincidencia,'%')}/></div><Events rows={d.overview} go={go}/></section></div><ReadingsComparison rows={rows.filter(r=>r.Situacao!=='Sem dados recentes')}/></>}
  </>
}
function Rules({board}){
  return <details className="activeRules"><summary>Regras ELT da cabine · {board.policy}</summary>{board.rules.map(rule=><p key={rule.name}><strong>{rule.name}</strong> · {rule.metric.toLowerCase()} {rule.operator} {rule.threshold} {rule.unit==='C'?'°C':'A'} · fase {rule.phase.toLowerCase()} · {rule.duration} s · lacuna máxima {rule.gap} s</p>)}</details>
}
const phaseFields=['Fase R','Fase S','Fase T'];
const levelLabels={ATENCAO:'Atenção',MODERADO:'Moderado',CRITICO:'Crítico'};
function Scale({label,metric,value,unit,rules}){
  const bands=rules.filter(r=>r.metric===metric&&r.phase==='QUALQUER'&&['>','>='].includes(r.operator)&&Number(r.threshold)>0).sort((a,b)=>Number(a.threshold)-Number(b.threshold));
  const top=Math.max(1,Number(value)||0,...bands.map(r=>Number(r.threshold)))*1.1;
  const pos=v=>Math.max(0,Math.min(100,100*Number(v)/top))+'%';
  return <article className="signalScale"><div><h3>{label}</h3><strong>{measure(value,unit)}</strong></div>
    <div className="signalTrack" aria-hidden="true">{bands.map(r=><i key={r.name} data-band={r.severity} style={{left:pos(r.threshold)}}/>)}{value!=null&&<b style={{left:pos(value)}}/>}</div>
    <div className="scaleLegend">{bands.length?bands.map(r=><span key={r.name} data-band={r.severity}>{levelLabels[r.severity]||r.severity} {r.operator} {fmt(r.threshold)} {unit}</span>):<span>Consulte as regras de cada fase abaixo</span>}</div></article>
}
function DataPairs({items}){
  return <dl className="dataPairs">{items.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
}
export function Detail({d,board,history,sensor,setSensor,phase,setPhase}){
  const r=d.detail?.[0]||{},counts=d.counts?.[0]||{},props={start:board.start,end:board.end,bucket:board.bucket};
  const traces=<div className="protoColumns phaseTraces">{[['temperature','Temperatura','°C'],['current','Corrente','A']].map(([k,t,u])=><Trace key={k} title={t+' por fase'} rows={d[k]} fields={phaseFields} unit={u} {...props}/>)}</div>;
  if(history)return <><div className="metricRow">{[['Episódios','total'],['Críticas','criticos'],['Moderadas','moderados'],['Em atenção','atencao']].map(([label,k])=><Card key={k} title={label} value={fmt(counts[k],0)} note={k==='total'?fmt(counts.dias_observados,0)+' dias com leituras válidas':undefined}/>)}<Card title="Exposição confirmada" value={duration(d.hours[0]?.Horas)}/></div>{traces}<Box title="Episódios por hora de confirmação">{d.hourly.length?<div className="eventScroll"><table><thead><tr>{['Hora',...levels].map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>{d.hourly.map(r=><tr key={r.time}><td>{date(r.time)}</td><td>{r.Atencao}</td><td>{r.Moderados}</td><td>{r.Criticos}</td></tr>)}</tbody></table></div>:<Empty>Sem episódios no período.</Empty>}</Box><Events rows={d.events} episodes/><Rules board={board}/></>;
  const state=stateNames[r.estado]||'Sem leitura',unit=sensor==='corrente'?'A':'°C';
  return <><section className="signalDeck">
    <div className="signalHead"><div><small>ESTADO NO FIM DO PERÍODO</small><h2>{board.cabin.replace('cabine-','Cabine ')}</h2></div><span className={'statePill '+statusClass(state)}>{state}</span></div>
    <div className="signalScales"><Scale label="Temperatura máxima entre fases" metric="TEMPERATURA" value={r.temperatura} unit="°C" rules={board.rules}/><Scale label="Corrente máxima entre fases" metric="CORRENTE" value={r.corrente} unit="A" rules={board.rules}/></div></section>
    <div className="investGrid"><div className="investMain"><Trace title="Carregamento da cabine" rows={d.load} fields={['Carregamento','Padrão calculado']} unit="A" {...props}/>
    <DataPairs items={[[ 'Pico observado',measure(r.pico,'A')],['Horário do pico',r.pico_hora?clock(r.pico_hora):'—'],['Tempo no pico',measure(r.duracao_pico,'s')],['Padrão calculado',measure(r.padrao,'A')]]}/></div>
    <Box title="Saúde do sensor"><div className="sensorControls"><label>Grandeza<select value={sensor} onChange={e=>setSensor(e.target.value)}><option value="temperatura">Temperatura</option><option value="corrente">Corrente</option></select></label><label>Fase<select value={phase} onChange={e=>setPhase(e.target.value)}>{['A','B','C'].map((f,i)=><option key={f} value={f}>{'RST'[i]} ({f})</option>)}</select></label></div>
    <DataPairs items={[['Comunicação',r.sensor_estado||'Sem leitura'],['Última leitura',measure(r.sensor_valor,unit)],['Idade da leitura',measure(r.sensor_idade,'s')],['Faixa da leitura',stateNames[r.sensor_severity]||'Sem classificação']]}/><h4 className="scopeLabel">Maior fase · {sensor}</h4><DataPairs items={[['Desvio da referência',measure(r.desvio_atual,unit)],['Acima da referência',measure(r.tempo_desvio,'s')],['Em nível crítico',measure(r.tempo_critico,'s')]]}/></Box></div>
    {traces}<div className="protoColumns"><Box title="Equilíbrio entre fases"><DataPairs items={[['Desvio máximo',measure(r.desequilibrio,'%')],['Média das fases',measure(r.media_fases,'A')],...['a','b','c'].map((f,i)=>['Fase '+'RST'[i],measure(r['corrente_'+f],'A')+' · '+measure(r['delta_pct_'+f],'%')+' · '+measure(r['delta_'+f],'A')+' · '+(r['saude_'+f]||'Sem leitura')])]}/></Box>
    <Box title="Evolução térmica"><DataPairs items={[['Margem para 90 °C',measure(r.margem,'°C')],['Variação',measure(r.taxa,'°C/min')],['Tendência',r.tendencia||'Sem estimativa']]}/></Box></div><Rules board={board}/></>
}
const monthLabel=ym=>new Date(String(ym).slice(0,7)+'-01T12:00:00Z').toLocaleDateString('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'});
const change=v=>v==null?'Sem comparação anterior':(v>0?'+':'')+fmt(v)+'% sobre o período anterior';
const kindName=k=>({temperatura:'Temperatura elevada',corrente:'Sobrecarga'}[k]||k);
export function Trends({d,board}){
  const amps=d.amps[0],temp=d.temp[0],plant=d.plantTemp[0]?.valor;
  const hours=d.exposure[0]?.Horas,prior=d.previousExposure[0]?.Horas;
  const observed=d.months.reduce((total,m)=>total+Number(m.Dias),0);
  const eligible=d.months.filter(m=>m.Dias>=20).length;
  const forecast=d.forecast.find(r=>r.Critico!=null);
  const leaders=d.evidence.filter(r=>r.Confirmacoes===d.evidence[0]?.Confirmacoes);
  const name=board.cabin.replace('cabine-','Cabine ');
  const props={start:board.start,end:board.end,bucket:board.bucket,monthly:true,fields:['Observado','Referência']};
  const series=rows=>rows.map(r=>({...r,Observado:r.Historico,Referência:r.Projecao}));
  const gap=temp.Atual!=null&&plant!=null?temp.Atual-plant:null;
  return <><div className="metricRow">
    <Card title="Utilização média da corrente" value={amps.Atual!=null&&board.capacity?measure(100*amps.Atual/board.capacity,'%'):'Sem leitura'} note={measure(amps.Atual,'A')+' de '+measure(board.capacity,'A')+' · '+change(amps.Variacao_percentual)}/>
    <Card title="Temperatura média da cabine" value={measure(temp.Atual,'°C')} note={gap==null?'Sem comparação com a planta':measure(Math.abs(gap),'°C')+(gap>=0?' acima':' abaixo')+' da planta ('+measure(plant,'°C')+') · '+change(temp.Variacao_percentual)}/>
    <Card title="Exposição confirmada" value={duration(hours)} note={prior==null?'Período anterior sem medição':'Anterior: '+duration(prior)+(prior>0&&hours!=null?' · '+change(100*(hours-prior)/prior):'')}/>
    <Card title="Disponibilidade simulada" value={d.availability[0]?.Estado||'Sem registro'} note="Cenário de demonstração com paradas programadas."/></div>
    <div className="protoColumns"><Box title="Principal fator de risco observado"><strong>{leaders.length?leaders.map(r=>kindName(r.Tipo)).join(' e '):'Sem confirmações'}</strong><p>{leaders.length?fmt(leaders[0].Confirmacoes,0)+' episódios por tipo líder no período':'Nenhuma regra confirmada neste recorte.'}</p></Box>
    <Box title="Base da projeção"><strong>{name} · {observed} dias observados</strong><p>{eligible} meses com pelo menos 20 dias de leitura. A referência usa a média desses meses e exige pelo menos três. Meses nas extremidades do intervalo podem estar incompletos.</p></Box></div>
    <div className="protoColumns"><Trace title="Alertas por mês · observado e referência" unit="" rows={series(d.alerts)} {...props}/><Trace title="Corrente média mensal · observado e referência" unit="A" rows={series(d.current)} {...props}/></div>
    <div className="protoColumns"><Box title="Alertas por nível e mês"><div className="eventScroll"><table><thead><tr>{['Mês','Dias observados',...levels].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{d.months.map(r=><tr key={r.Mes}><td>{monthLabel(r.Mes)}</td><td>{r.Dias}</td>{['Atencao','Moderado','Critico'].map(k=><td key={k}>{fmt(r[k],0)}</td>)}</tr>)}</tbody></table></div>{forecast?<><h4>Referência mensal · {monthLabel(forecast.Mes)} a {monthLabel(d.forecast.at(-1).Mes)}</h4><Bars items={['Atencao','Moderado','Critico'].map((k,i)=>[levels[i],Number(forecast[k]),['#ddbb59','#ed9658','#e77889'][i]])}/><p>A mesma média se aplica a cada um dos três meses. Valores fracionários são contagens esperadas.</p></>:<Empty>Histórico insuficiente para projetar.</Empty>}</Box>
    <Box title="Chance de pelo menos um alerta em 90 dias"><div className="eventScroll"><table><thead><tr><th>Evento</th><th>Dias com alerta</th><th>Estimativa</th></tr></thead><tbody>{d.probability.map(r=>{
      const evidence=d.evidence.find(e=>e.Tipo===r.Tipo);
      const tracked=['temperatura','corrente'].includes(r.Tipo);
      const percent=r.Probabilidade_percentual;
      return <tr key={r.Tipo}><td>{tracked?kindName(r.Tipo):'Desequilíbrio de fases'}</td><td>{tracked&&observed?fmt(evidence?.Dias_alerta??0,0):'—'}</td><td>{!tracked?'Sem série de eventos':percent==null?'Histórico insuficiente':percent>=99.9?'≥ 99,9%':measure(percent,'%')}</td></tr>
    })}</tbody></table></div><p>Modelo de Poisson com taxa constante. Episódios frequentes aproximam a estimativa de 100%. O cálculo exige 60 dias observados e estima a ocorrência de alertas ELT.</p></Box></div></>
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
  return <div className={'protoBoard board-'+view}><div className="dataLine"><span>{board?'Consultado às '+clock(board.end)+' · ELT '+board.policy:'Telemetria do laboratório'}{board?.includesScenario&&<strong className="demoFlag">Inclui histórico simulado</strong>}</span><button onClick={()=>refresh(n=>n+1)}>Atualizar</button></div>
    {!board?<p role="status" className="quietState">{result?.key===key?result.error:'Consultando as leituras…'}</p>:['analista','gestor'].includes(view)?<Fleet d={board.data} manager={view==='gestor'} go={go}/>:view==='tendencias'?<Trends d={board.data} board={board}/>:<Detail d={board.data} board={board} history={view==='historico'} {...{sensor,setSensor,phase,setPhase}}/>}</div>
}
