const $=id=>document.getElementById(id), today=()=>new Date().toISOString().slice(0,10);
const STORE='workflow_v1';
const CLOUD_CONFIG_KEY='workflow_supabase_config';
let supabaseClient=null, cloudUser=null, cloudTimer=null, cloudBusy=false;
let db=JSON.parse(localStorage.getItem(STORE)||'{"cases":[],"minutes":[],"turn":null,"settings":{"reminders":[7,3,1,0]},"agenda":{}}');
db.agenda=db.agenda&&typeof db.agenda==='object'?db.agenda:{};
// Migrazione compatibile con i fascicoli già esistenti: unifica scheda processo/sentenza.
(db.cases||[]).forEach(c=>{if(c.processSheetDone&&!c.sheetDone)c.sheetDone=true;delete c.processSheetDone;delete c.notesDone;});
const save=()=>{try{localStorage.setItem(STORE,JSON.stringify(db));render();scheduleCloudSave()}catch(err){console.error(err);toast('Errore nel salvataggio: memoria browser non disponibile')}};
function cloudStatus(msg){const el=$('cloudStatus');if(el)el.textContent=msg;const agendaEl=$('agendaSyncStatus');if(agendaEl)agendaEl.textContent=msg}
function cloudConfig(){try{return JSON.parse(localStorage.getItem(CLOUD_CONFIG_KEY)||'{}')}catch{return {}}}
function initSupabase(){const c=cloudConfig();if(!c.url||!c.key||!window.supabase){supabaseClient=null;return false}supabaseClient=window.supabase.createClient(c.url,c.key);return true}
function scheduleCloudSave(){if(!cloudUser||!supabaseClient)return;clearTimeout(cloudTimer);cloudTimer=setTimeout(()=>{if(cloudBusy){scheduleCloudSave();return}pushCloudData()},900)}
async function pushCloudData(){if(!cloudUser||!supabaseClient)return;cloudBusy=true;try{const {error}=await supabaseClient.from('workflow_data').upsert({user_id:cloudUser.id,data:db,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error;cloudStatus('Sincronizzato · '+new Date().toLocaleTimeString('it-IT'));}catch(e){console.error(e);cloudStatus('Errore di sincronizzazione: '+(e.message||'verifica la connessione'))}finally{cloudBusy=false}}
async function loadCloudData(){if(!cloudUser||!supabaseClient)return;cloudStatus('Connessione al tuo archivio…');try{const {data,error}=await supabaseClient.from('workflow_data').select('data').eq('user_id',cloudUser.id).maybeSingle();if(error)throw error;if(data?.data){db=data.data;db.agenda=db.agenda&&typeof db.agenda==='object'?db.agenda:{};localStorage.setItem(STORE,JSON.stringify(db));render();cloudStatus('Archivio cloud caricato e sincronizzato.')}else{await pushCloudData();cloudStatus('Primo dispositivo: archivio locale copiato nel cloud.')} }catch(e){console.error(e);cloudStatus('Errore: '+(e.message||'impossibile leggere il cloud'))}}
async function cloudAuth(action){if(!initSupabase()){cloudStatus('Inserisci prima URL e chiave Supabase corretti.');return}const email=$('cloudEmail').value.trim(),password=$('cloudPassword').value;if(!email||!password){cloudStatus('Inserisci email e password.');return}cloudStatus('Operazione in corso…');let result=action==='signup'?await supabaseClient.auth.signUp({email,password}):await supabaseClient.auth.signInWithPassword({email,password});if(result.error){cloudStatus('Errore: '+result.error.message);return}if(result.data.session){cloudUser=result.data.user;await loadCloudData()}else cloudStatus('Registrazione avviata: controlla la tua email per confermare l’account.')}
async function restoreCloudSession(){if(!initSupabase())return;const {data}=await supabaseClient.auth.getSession();if(data.session){cloudUser=data.session.user;await loadCloudData()}else cloudStatus('Configurazione salvata. Accedi con il tuo account personale.')}
$('saveCloudConfig').onclick=()=>{const url=$('sbUrl').value.trim().replace(/\/$/,''),key=$('sbKey').value.trim();if(!url||!key){cloudStatus('Inserisci URL e chiave del progetto.');return}localStorage.setItem(CLOUD_CONFIG_KEY,JSON.stringify({url,key}));initSupabase();cloudStatus('Configurazione salvata in questo dispositivo. Ora accedi.');};
$('cloudLogin').onclick=()=>cloudAuth('login');$('cloudSignup').onclick=()=>cloudAuth('signup');$('cloudLogout').onclick=async()=>{if(supabaseClient)await supabaseClient.auth.signOut();cloudUser=null;cloudStatus('Disconnesso. I dati restano su questo dispositivo e nel cloud.');};

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('it-IT'):'—';
const days=d=>Math.ceil((new Date(d+'T00:00:00')-new Date(today()+'T00:00:00'))/86400000);
const isAnte=c=>c.rite==='ante';
const taskList=c=>isAnte(c)?[{key:'sheetDone',label:'Scheda del processo'},{key:'anteDraftDone',label:'Bozza di sentenza consegnata'},{key:'maximDone',label:'Massima'}]:[{key:'hearingDone',label:'Udienza svolta'},{key:'conclusionalNotesDone',label:'Termine deposito note difensive conclusionali'},{key:'sheetDone',label:'Scheda del processo'},{key:'draftDone',label:'Bozza di sentenza consegnata'},{key:'postMaximDone',label:'Massima redatta'}];
const doneCount=c=>taskList(c).filter(t=>c[t.key]).length;
const isComplete=c=>doneCount(c)===taskList(c).length;
const caseDates=c=>isAnte(c)?[{date:c.precConclusions,key:'precDone',label:'Udienza di precisazione delle conclusioni'},{date:c.conclusionsDue,key:'conclusionsDone',label:'Deposito comparse conclusionali'},{date:c.repliesDue,key:'repliesDone',label:'Deposito memorie di replica'},{date:c.anteJudgmentDue,key:'anteJudgmentDone',label:'Deposito sentenza'}]:[{date:c.hearing,key:'hearingDone',label:'Udienza di discussione orale'},{date:c.conclusionalNotesDue,key:'conclusionalNotesDone',label:'Termine deposito note difensive conclusionali'},{date:c.judgmentDue,key:'judgmentDueDone',label:'Deposito sentenza'}];
const allDeadlines=()=>db.cases.flatMap(c=>caseDates(c).filter(x=>x.date).map(x=>({...x,nrg:c.nrg,judge:c.judge,rite:c.rite,caseId:c.id,completed:!!c[x.key]}))).sort((a,b)=>a.date.localeCompare(b.date));
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2300)}
function go(v){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id===v));document.querySelectorAll('.navbtn').forEach(x=>x.classList.toggle('active',x.dataset.view===v));window.scrollTo(0,0);render()}
document.querySelectorAll('.navbtn').forEach(b=>b.onclick=()=>go(b.dataset.view));
document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>go(b.dataset.goto));
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('[data-action="new-case"]').forEach(b=>b.onclick=()=>openCase());
document.querySelectorAll('[data-action="new-minute"]').forEach(b=>b.onclick=()=>openMinute());
document.querySelectorAll('[data-action="set-turn"]').forEach(b=>b.onclick=()=>openTurn());
document.addEventListener('click',e=>{const b=e.target.closest('[data-action="set-turn"]');if(b){e.preventDefault();openTurn()}});
function populateAssignmentYears(){const sel=$('assignmentYear');if(!sel)return;const y=new Date().getFullYear();sel.innerHTML=Array.from({length:y-1999+3},(_,i)=>y+2-i).map(n=>`<option value="${n}">${n}</option>`).join('')}
populateAssignmentYears();
function toggleRiteFields(){let ante=$('caseRite').value==='ante';$('anteFields').classList.toggle('hidden',!ante);$('postFields').classList.toggle('hidden',ante);$('postChecklist').classList.toggle('hidden',ante)}
$('caseRite').onchange=toggleRiteFields;
function openCase(c=null){
 $('caseForm').reset();$('caseId').value=c?.id||'';$('caseDialogTitle').textContent=c?'Modifica fascicolo':'Nuovo fascicolo';$('deleteCase').style.display=c?'inline-block':'none';
 $('caseRite').value=c?.rite||'post';$('assignmentYear').value=c?.assignmentYear||((c?.createdAt||new Date().toISOString()).slice(0,4));
 const fields=['nrg','judge','hearing','conclusionalNotesDue','notesDue','judgmentDue','precConclusions','conclusionsDue','repliesDue','anteJudgmentDue','notes'];
 fields.forEach(k=>{const el=$(k);if(el)el.value=c?.[k]||''});
 const checks=['hearingDone','conclusionalNotesDone','sheetDone','draftDone','postMaximDone','anteDraftDone','maximDone','precDone','conclusionsDone','repliesDone','anteJudgmentDone'];
 checks.forEach(k=>{const el=$(k);if(el)el.checked=!!c?.[k]});
 toggleRiteFields();const dlg=$('caseDialog');if(dlg&&typeof dlg.showModal==='function')dlg.showModal();else toast('Il modulo non è supportato da questo browser')
}
$('caseForm').onsubmit=e=>{
 e.preventDefault();if(!$('nrg').value.trim()){ $('nrg').focus();toast('Inserisci il numero N.R.G.');return;}if(!$('assignmentYear').value){$('assignmentYear').focus();toast('Indica l’anno di assegnazione');return;}let id=$('caseId').value,previous=id?db.cases.find(x=>x.id===id):null;
 let c={id:id||crypto.randomUUID(),createdAt:previous?.createdAt||new Date().toISOString(),nrg:$('nrg').value.trim(),assignmentYear:$('assignmentYear').value,judge:$('judge').value.trim(),rite:$('caseRite').value,notes:$('notes').value};
 const fields=['hearing','conclusionalNotesDue','notesDue','judgmentDue','precConclusions','conclusionsDue','repliesDue','anteJudgmentDue'];
 fields.forEach(k=>{const el=$(k);if(el)c[k]=el.value});
 const checks=['hearingDone','conclusionalNotesDone','sheetDone','draftDone','postMaximDone','anteDraftDone','maximDone','precDone','conclusionsDone','repliesDone','anteJudgmentDone'];
 checks.forEach(k=>{const el=$(k);if(el)c[k]=el.checked});
 c.taskDates={...(previous?.taskDates||{})};
 checks.forEach(k=>{const el=$(k);if(!el)return;if(el.checked){if(!previous?.[k])c.taskDates[k]=today();else if(previous?.taskDates?.[k])c.taskDates[k]=previous.taskDates[k]}else delete c.taskDates[k]});
 if(!c.nrg)return;let i=db.cases.findIndex(x=>x.id===id);if(i>=0)db.cases[i]=c;else db.cases.unshift(c);
 $('caseDialog').close();save();toast('Fascicolo salvato')
};
$('deleteCase').onclick=()=>{let id=$('caseId').value;if(id&&confirm('Eliminare questo fascicolo?')){db.cases=db.cases.filter(x=>x.id!==id);$('caseDialog').close();save();toast('Fascicolo eliminato')}};
function openMinute(m=null){$('minuteForm').reset();$('minuteId').value=m?.id||'';$('minuteDialogTitle').textContent=m?'Modifica verbalizzazione':'Nuova verbalizzazione';$('deleteMinute').style.display=m?'inline-block':'none';$('minuteRollSignedWrap').classList.toggle('hidden',!m);$('minuteDate').value=m?.date||today();$('minuteJudge').value=m?.judge||'';$('minuteSection').value=m?.section||'';$('minuteType').value=m?.type||'Udienze civili';$('minuteCaseCount').value=Number.isInteger(Number(m?.caseCount))?Math.max(0,Number(m.caseCount)):0;$('minuteRollSigned').checked=!!m?.rollSigned;$('minuteNotes').value=m?.notes||'';$('minuteDialog').showModal()}
$('minuteForm').onsubmit=e=>{e.preventDefault();let id=$('minuteId').value,m={id:id||crypto.randomUUID(),date:$('minuteDate').value,judge:$('minuteJudge').value,section:$('minuteSection').value,type:$('minuteType').value,caseCount:Math.max(0,parseInt($('minuteCaseCount').value||'0',10)||0),rollSigned:$('minuteRollSigned').checked,notes:$('minuteNotes').value};let i=db.minutes.findIndex(x=>x.id===id);if(i>=0)db.minutes[i]=m;else db.minutes.push(m);db.minutes.sort((a,b)=>b.date.localeCompare(a.date));$('minuteDialog').close();save();toast('Verbalizzazione salvata')};
$('deleteMinute').onclick=()=>{let id=$('minuteId').value;if(id&&confirm('Eliminare questa verbalizzazione?')){db.minutes=db.minutes.filter(x=>x.id!==id);$('minuteDialog').close();save()}};
function openTurn(){$('turnDate').value=db.turn?.date||'';$('turnJudge').value=db.turn?.judge||'';$('turnNotes').value=db.turn?.notes||'';$('deleteTurn').style.display=db.turn?.date?'inline-block':'none';$('turnDialog').showModal()}
$('turnForm').onsubmit=e=>{e.preventDefault();db.turn={date:$('turnDate').value,judge:$('turnJudge').value,notes:$('turnNotes').value};$('turnDialog').close();save();toast('Prossimo turno aggiornato')};
$('deleteTurn').onclick=()=>{
 if(!db.turn?.date)return;
 const turnDate=db.turn.date;
 const turnJudge=String(db.turn.judge||'').trim().toLocaleLowerCase('it-IT');
 const linkedMinutes=db.minutes.filter(m=>m.date===turnDate&&String(m.judge||'').trim().toLocaleLowerCase('it-IT')===turnJudge);
 const message=linkedMinutes.length
  ? `Eliminare il turno del ${fmt(turnDate)} e la relativa verbalizzazione dallo storico? Verranno eliminate ${linkedMinutes.length} verbalizzazioni associate per data e Collegio. L'operazione non può essere annullata.`
  : `Eliminare il turno programmato del ${fmt(turnDate)}? Non è stata trovata una verbalizzazione con la stessa data e lo stesso Collegio.`;
 if(confirm(message)){
  db.turn=null;
  if(linkedMinutes.length){
   const linkedIds=new Set(linkedMinutes.map(m=>m.id));
   db.minutes=db.minutes.filter(m=>!linkedIds.has(m.id));
  }
  $('turnDialog').close();
  save();
  toast(linkedMinutes.length?'Turno e verbalizzazione eliminati':'Turno programmato eliminato');
 }
};
function stat(label,value,sub=''){return `<div class="stat"><div class="label">${label}</div><strong>${value}</strong><small>${sub}</small></div>`}
function deadlineRow(d){let n=days(d.date),p=n<0?`In ritardo di ${-n} gg`:n===0?'Oggi':`Tra ${n} giorni`;return `<div class="row deadline-row"><div><strong>${esc(d.label)} · ${esc(d.nrg||'')}</strong><small>${fmt(d.date)}${d.judge?' · '+esc(d.judge):''}${d.rite==='ante'?' · Ante-Cartabia':' · Post-Cartabia'}</small><label class="deadline-check"><input type="checkbox" data-deadline-case="${esc(d.caseId)}" data-deadline-key="${esc(d.key)}" ${d.completed?'checked':''}> Completata</label></div><span class="pill ${d.completed?'green':n<0?'red':n<=3?'amber':''}">${d.completed?'Eseguito':p}</span></div>`}
function renderHome(){let cs=db.cases,dl=allDeadlines();$('summaryCards').innerHTML=stat('Fascicoli totali',cs.length)+stat('In lavorazione',cs.filter(c=>!isComplete(c)).length)+stat('Completati',cs.filter(isComplete).length)+stat('Scadenze superate',dl.filter(d=>!d.completed&&days(d.date)<0).length);
 $('homeDeadlines').innerHTML=dl.slice(0,5).map(deadlineRow).join('')||'<div class="empty">Nessuna scadenza aperta.</div>';
 $('recentCases').innerHTML=cs.slice(0,5).map(c=>`<div class="row"><div><strong>${esc(c.nrg)}</strong><small>${esc(c.judge||'Consigliere non indicato')} · ${isAnte(c)?'Rito ante-Cartabia':'Rito post-Cartabia'} · ${doneCount(c)}/${taskList(c).length} adempimenti</small></div><span class="pill ${isComplete(c)?'green':''}">${isComplete(c)?'Completato':'In lavorazione'}</span></div>`).join('')||'<div class="empty">Inserisci il tuo primo fascicolo.</div>';
 $('nextTurn').innerHTML=db.turn?.date?`<div class="date">${fmt(db.turn.date)}</div><strong>${esc(db.turn.judge||'Collegio da indicare')}</strong><p class="muted">${days(db.turn.date)>=0?'Mancano '+days(db.turn.date)+' giorni':'Turno passato: aggiorna la data.'}</p>${db.turn.notes?`<small>${esc(db.turn.notes)}</small>`:''}<div class="turn-edit"><button class="secondary" type="button" data-action="set-turn">Modifica turno</button></div>`:'<div class="empty">Non hai ancora impostato il prossimo turno.<br><button class="secondary" data-action="set-turn">Imposta prossimo turno</button></div>'}
function renderCases(){
 let q=$('caseSearch').value.toLowerCase(),f=$('caseFilter').value;
 let cs=db.cases.filter(c=>(c.nrg+' '+c.assignmentYear+' '+c.judge+' '+(c.rite||'')).toLowerCase().includes(q));
 if(f==='open')cs=cs.filter(c=>!isComplete(c));
 if(f==='done')cs=cs.filter(isComplete);
 if(f==='late')cs=cs.filter(c=>caseDates(c).some(d=>d.date&&!c[d.key]&&days(d.date)<0));
 const groups={};
 cs.forEach(c=>{
  const year=String(c.assignmentYear||((c.createdAt||'').slice(0,4))||'Anno non indicato');
  (groups[year]??=[]).push(c);
 });
 const years=Object.keys(groups).sort((a,b)=>{
  if(a==='Anno non indicato')return 1;
  if(b==='Anno non indicato')return -1;
  return Number(b)-Number(a);
 });
 $('caseList').innerHTML=years.length?years.map((year,index)=>`
  <details class="case-year-group"${index===0?' open':''}>
   <summary class="case-year-heading">
    <span>Anno ${esc(year)}</span>
    <span class="case-year-count">${groups[year].length} ${groups[year].length===1?'fascicolo':'fascicoli'}</span>
   </summary>
   <div class="case-year-list">${groups[year].map(c=>{
    let p=Math.round(doneCount(c)/taskList(c).length*100),dates=caseDates(c);
    let next=dates.filter(x=>x.date).map(x=>`${x.label}: ${fmt(x.date)}`).join(' · ');
    return `<article class="casecard" data-id="${c.id}"><h3>${esc(c.nrg)} <span class="pill">${isAnte(c)?'Rito ante-Cartabia':'Rito post-Cartabia'}</span></h3><p>${esc(c.judge||'Consigliere relatore non indicato')}</p><div class="progress"><span style="width:${p}%"></span></div><small>${p}% · ${doneCount(c)}/${taskList(c).length} adempimenti completati</small><p style="margin-top:8px">${esc(next)}</p></article>`;
   }).join('')}</div>
  </details>`).join(''):'<div class="empty">Nessun fascicolo trovato.</div>';
 document.querySelectorAll('.casecard').forEach(el=>el.onclick=()=>openCase(db.cases.find(c=>c.id===el.dataset.id)));
}
function renderDeadlines(){$('deadlineList').innerHTML=allDeadlines().map(deadlineRow).join('')||'<div class="empty">Nessuna scadenza registrata.</div>';document.querySelectorAll('[data-deadline-case]').forEach(ch=>ch.onchange=()=>{let c=db.cases.find(x=>x.id===ch.dataset.deadlineCase);if(!c)return;c[ch.dataset.deadlineKey]=ch.checked;save();toast(ch.checked?'Scadenza segnata come eseguita':'Completamento rimosso')})}
function renderCalendar(){let m=$('calendarMonth').value||today().slice(0,7);$('calendarMonth').value=m;let ev=[];db.cases.forEach(c=>caseDates(c).forEach(({label,date})=>{if(date&&date.startsWith(m))ev.push({date,label,nrg:c.nrg,rite:c.rite})}));if(db.turn?.date?.startsWith(m))ev.push({date:db.turn.date,label:'Turno verbalizzazione',nrg:db.turn.judge||''});db.minutes.filter(x=>x.date.startsWith(m)).forEach(x=>ev.push({date:x.date,label:'Verbalizzazione effettuata',nrg:x.judge||''}));ev.sort((a,b)=>a.date.localeCompare(b.date));$('calendarEvents').innerHTML=ev.map(x=>`<div class="row"><div><strong>${esc(x.label)} · ${esc(x.nrg)}</strong><small>${fmt(x.date)}${x.rite?' · '+(x.rite==='ante'?'Rito ante-Cartabia':'Rito post-Cartabia'):''}</small></div></div>`).join('')||'<div class="empty">Nessun evento nel mese selezionato.</div>'}
let agendaMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
const agendaDateKey=(y,m,d)=>`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
function renderAgenda(){
 const title=$('agendaMonthTitle'),grid=$('agendaGrid');if(!title||!grid)return;
 const y=agendaMonth.getFullYear(),m=agendaMonth.getMonth();
 title.textContent=agendaMonth.toLocaleDateString('it-IT',{month:'long',year:'numeric'});
 const first=new Date(y,m,1),offset=(first.getDay()+6)%7,total=new Date(y,m+1,0).getDate(),cells=Math.ceil((offset+total)/7)*7;
 let html='';
 for(let i=0;i<cells;i++){
  const day=i-offset+1;
  if(day<1||day>total){html+='<div class="agenda-day agenda-empty" aria-hidden="true"></div>';continue}
  const key=agendaDateKey(y,m,day),value=db.agenda[key]||'',isToday=key===today();
  const dayDeadlines=allDeadlines().filter(item=>item.date===key);
  const deadlineHtml=dayDeadlines.map(item=>`<div class="agenda-deadline${item.completed?' agenda-deadline-done':''}" title="${esc(item.label)} · ${esc(item.nrg)}"><span class="agenda-deadline-status">${item.completed?'✓':'•'}</span><span class="agenda-deadline-text"><strong>${esc(item.nrg||'Fascicolo')}</strong><small>${esc(item.label)}</small></span></div>`).join('');
  html+=`<div class="agenda-day${isToday?' agenda-today':''}"><div class="agenda-dayhead"><span class="agenda-daynum">${day}</span>${isToday?'<span class="agenda-today-label">Oggi</span>':''}</div>${deadlineHtml?`<div class="agenda-deadlines" aria-label="Scadenze del giorno">${deadlineHtml}</div>`:''}<textarea data-agenda-date="${key}" aria-label="Annotazioni del ${day} ${title.textContent}" placeholder="Aggiungi un'annotazione…">${esc(value)}</textarea></div>`;
 }
 grid.innerHTML=html;
 grid.querySelectorAll('[data-agenda-date]').forEach(area=>area.addEventListener('input',()=>{
  const key=area.dataset.agendaDate,val=area.value;
  if(val.trim())db.agenda[key]=val;else delete db.agenda[key];
  try{localStorage.setItem(STORE,JSON.stringify(db));scheduleCloudSave()}catch(err){console.error(err);toast('Errore nel salvataggio locale')}
  const hint=$('agendaSyncStatus');if(hint)hint.textContent='Annotazione salvata sul dispositivo; sincronizzazione cloud in corso…';
 }));
}
$('agendaPrev').onclick=()=>{agendaMonth=new Date(agendaMonth.getFullYear(),agendaMonth.getMonth()-1,1);renderAgenda()};
$('agendaNext').onclick=()=>{agendaMonth=new Date(agendaMonth.getFullYear(),agendaMonth.getMonth()+1,1);renderAgenda()};
$('agendaToday').onclick=()=>{agendaMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);renderAgenda()};
function renderMinutes(){$('minutesSummary').innerHTML=stat('Verbalizzazioni registrate',db.minutes.length)+stat('Fascicoli ad udienza',db.minutes.reduce((n,m)=>n+(Number(m.caseCount)||0),0))+stat('Questo mese',db.minutes.filter(m=>m.date.slice(0,7)===today().slice(0,7)).length)+stat('Questo anno',db.minutes.filter(m=>m.date.slice(0,4)===today().slice(0,4)).length)+stat('Prossimo turno',db.turn?.date?fmt(db.turn.date):'—');$('turnDetail').innerHTML=db.turn?.date?`<div class="date">${fmt(db.turn.date)}</div><strong>${esc(db.turn.judge||'Collegio non indicato')}</strong><p class="muted">${days(db.turn.date)>=0?'Mancano '+days(db.turn.date)+' giorni':'Data trascorsa'}</p>${esc(db.turn.notes||'')}<div class="turn-edit"><button class="secondary" type="button" data-action="set-turn">Modifica turno</button></div>`:'<div class="empty">Nessun turno programmato.<br><button class="secondary" type="button" data-action="set-turn">Imposta prossimo turno</button></div>';$('minuteList').innerHTML=[...db.minutes].sort((a,b)=>b.date.localeCompare(a.date)).map(m=>`<div class="row" data-minute="${m.id}"><div><strong>${fmt(m.date)} · ${esc(m.judge||'Collegio non indicato')}</strong><small>${esc(m.section||'Sezione non indicata')} · ${esc(m.type)} · ${Number(m.caseCount)||0} fascicoli ad udienza · Firma del ruolino: <strong class="${m.rollSigned?'signed':'unsigned'}">${m.rollSigned?'Firmato':'Da firmare'}</strong> ${m.notes?'· '+esc(m.notes):''}</small></div><div class="rowactions"><button class="secondary editminute">Modifica</button><button class="danger deleteminute">Elimina</button></div></div>`).join('')||'<div class="empty">Nessuna verbalizzazione registrata.</div>';document.querySelectorAll('.editminute').forEach(b=>b.onclick=()=>openMinute(db.minutes.find(m=>m.id===b.closest('[data-minute]').dataset.minute)));document.querySelectorAll('.deleteminute').forEach(b=>b.onclick=()=>{const id=b.closest('[data-minute]').dataset.minute;const m=db.minutes.find(x=>x.id===id);if(!m)return;if(confirm(`Eliminare la verbalizzazione del ${fmt(m.date)}${m.judge?' · '+m.judge:''}? L'operazione non può essere annullata.`)){db.minutes=db.minutes.filter(x=>x.id!==id);save();toast('Verbalizzazione eliminata')}})}
function taskEntries(c){
 const entries=[{label:'Schede del processo',keys:['sheetDone']},{label:'Bozze di sentenza consegnate',keys:['draftDone','anteDraftDone']},{label:'Massime redatte',keys:['postMaximDone','maximDone']}];
 if(!isAnte(c))entries.push({label:'Udienze svolte',keys:['hearingDone']});
 return entries;
}
function taskCompletionDate(c,key){
 return c.taskDates?.[key]||c.createdAt?.slice(0,10)||'';
}
function statsDateRange(period){
 const n=today(),y=n.slice(0,4),m=n.slice(0,7);
 if(period==='year')return [y+'-01-01',y+'-12-31'];
 if(period==='month')return [m+'-01',m+'-31'];
 if(period==='last30'){let d=new Date(n+'T12:00:00');d.setDate(d.getDate()-29);return [d.toISOString().slice(0,10),n]}
 if(period==='custom')return [$('statsFrom').value||'0000-01-01',$('statsTo').value||'9999-12-31'];
 return ['0000-01-01','9999-12-31'];
}
function renderStats(){
 const period=$('statsPeriod').value,custom=period==='custom';
 $('statsCustom').classList.toggle('hidden',!custom);
 const [from,to]=statsDateRange(period);
 const inRange=d=>!!d&&d>=from&&d<=to;
 const cases=db.cases;
 const created=cases.filter(c=>inRange((c.createdAt||'').slice(0,10)));
 const activityCases=cases.filter(c=>taskList(c).some(t=>c[t.key]&&inRange(taskCompletionDate(c,t.key))));
 const completedCases=activityCases.filter(c=>isComplete(c));
 const sheetCount=cases.filter(c=>c.sheetDone&&inRange(taskCompletionDate(c,'sheetDone'))).length;
 const draftCount=cases.filter(c=>{let k=isAnte(c)?'anteDraftDone':'draftDone';return c[k]&&inRange(taskCompletionDate(c,k))}).length;
 const maximCount=cases.filter(c=>{let k=isAnte(c)?'maximDone':'postMaximDone';return c[k]&&inRange(taskCompletionDate(c,k))}).length;
 const hearingCount=cases.filter(c=>!isAnte(c)&&c.hearingDone&&inRange(taskCompletionDate(c,'hearingDone'))).length;
 const conclusionalNotesCount=cases.filter(c=>!isAnte(c)&&c.conclusionalNotesDone&&inRange(taskCompletionDate(c,'conclusionalNotesDone'))).length;
 $('statsCards').innerHTML=stat('Fascicoli inseriti',created.length,'nel periodo')+stat('Fascicoli con attività',activityCases.length,'attività registrate nel periodo')+stat('Schede del processo',sheetCount,'conteggio unico per entrambi i riti')+stat('Bozze consegnate',draftCount,'ante e post-Cartabia aggregate')+stat('Massime redatte',maximCount,'ante e post-Cartabia aggregate')+stat('Udienze svolte',hearingCount,'rito post-Cartabia')+stat('Termini note conclusionali',conclusionalNotesCount,'rito post-Cartabia');
 const metrics=[['Schede del processo',sheetCount,activityCases.length],['Bozze di sentenza consegnate',draftCount,activityCases.length],['Massime redatte',maximCount,activityCases.length],['Udienze svolte',hearingCount,activityCases.length],['Termini note conclusionali',conclusionalNotesCount,activityCases.length]];
 $('completionBars').innerHTML=metrics.map(([label,n,den])=>{let p=den?Math.round(n/den*100):0;return `<div class="barline"><div><span>${label}</span><b>${n}</b></div><div class="bar"><span style="width:${p}%"></span></div></div>`}).join('');
 const judges={};created.forEach(c=>{let j=c.judge||'Non indicato';judges[j]=(judges[j]||0)+1});
 $('byJudge').innerHTML=Object.entries(judges).sort((a,b)=>b[1]-a[1]).map(([j,n])=>`<div class="row"><strong>${esc(j)}</strong><span class="pill">${n} fascicoli</span></div>`).join('')||'<div class="empty">Nessun fascicolo nel periodo.</div>';
 let months={};cases.forEach(c=>{
  const date=(c.createdAt||'').slice(0,10);if(inRange(date)){let m=date.slice(0,7);months[m]??={created:0,sheets:0,drafts:0,maxims:0};months[m].created++}
  taskList(c).forEach(t=>{if(c[t.key]&&inRange(taskCompletionDate(c,t.key))){let m=taskCompletionDate(c,t.key).slice(0,7);months[m]??={created:0,sheets:0,drafts:0,maxims:0};if(t.key==='sheetDone')months[m].sheets++;if(['draftDone','anteDraftDone'].includes(t.key))months[m].drafts++;if(['postMaximDone','maximDone'].includes(t.key))months[m].maxims++}})
 });
 $('monthlyStats').innerHTML=Object.entries(months).sort((a,b)=>a[0].localeCompare(b[0])).map(([m,v])=>`<div class="row monthly-row"><strong>${esc(m)}</strong><span>${v.created} fascicoli · ${v.sheets} schede · ${v.drafts} bozze · ${v.maxims} massime</span></div>`).join('')||'<div class="empty">Nessun dato nel periodo selezionato.</div>';
 $('statsFootnote').textContent='Per le attività già completate prima dell’aggiornamento, in assenza della data di completamento, viene utilizzata la data di creazione del fascicolo come riferimento storico. Le nuove attività registrano la data effettiva di completamento.';
}

function render(){renderHome();renderCases();renderDeadlines();renderCalendar();renderAgenda();renderMinutes();renderStats()}
$('caseSearch').oninput=renderCases;$('caseFilter').onchange=renderCases;$('calendarMonth').onchange=renderCalendar;$('statsPeriod').onchange=renderStats;$('statsFrom').onchange=renderStats;$('statsTo').onchange=renderStats;
$('notifyBtn').onclick=async()=>{if(!('Notification'in window)){toast('Notifiche non supportate da questo browser');return}let p=await Notification.requestPermission();toast(p==='granted'?'Notifiche abilitate in questo browser':'Permesso notifiche non concesso')};
function checkReminders(){if(!('Notification'in window)||Notification.permission!=='granted')return;let seen=JSON.parse(localStorage.getItem('workflow_notified')||'{}'),rem=db.settings.reminders||[7,3,1,0];allDeadlines().filter(d=>!d.completed).forEach(d=>{let n=days(d.date),key=d.nrg+'|'+d.key+'|'+d.date;if(rem.includes(n)&&!seen[key]){new Notification('WORKFLOW – Scadenza',{body:`${d.label}: ${d.nrg} (${n===0?'oggi':'tra '+n+' giorni'})`});seen[key]=today()}});if(db.turn?.date){let n=days(db.turn.date),key='turn|'+db.turn.date;if(rem.includes(n)&&!seen[key]){new Notification('WORKFLOW – Turno di verbalizzazione',{body:`Prossimo turno ${n===0?'oggi':'tra '+n+' giorni'}${db.turn.judge?' · '+db.turn.judge:''}`});seen[key]=today()}}localStorage.setItem('workflow_notified',JSON.stringify(seen))}
$('saveSettings').onclick=()=>{db.settings.reminders=[7,3,1,0].filter(n=>$('reminder'+n).checked);save();toast('Preferenze salvate')};
$('exportBtn').onclick=()=>download('workflow-backup-'+today()+'.json',JSON.stringify(db,null,2),'application/json');
$('csvBtn').onclick=()=>{let cols=['nrg','judge','rite','hearing','conclusionalNotesDue','notesDue','judgmentDue','precConclusions','conclusionsDue','repliesDue','anteJudgmentDue','hearingDone','conclusionalNotesDone','sheetDone','draftDone','postMaximDone','anteDraftDone','maximDone','notes'];let lines=[cols.join(';'),...db.cases.map(c=>cols.map(k=>'"'+String(c[k]??'').replace(/"/g,'""')+'"').join(';'))];download('workflow-fascicoli-'+today()+'.csv','\ufeff'+lines.join('\n'),'text/csv;charset=utf-8')};
function download(name,data,type){let a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u)}
$('importFile').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{let x=JSON.parse(await f.text());if(!Array.isArray(x.cases)||!Array.isArray(x.minutes))throw Error();if(confirm('Importare il backup? I dati attuali saranno sostituiti.')){db=x;save();toast('Backup importato')}}catch{toast('File di backup non valido')}e.target.value=''};
$('clearBtn').onclick=()=>{if(confirm('Attenzione: cancellare definitivamente tutti i dati salvati in questo browser?')){localStorage.removeItem(STORE);db={cases:[],minutes:[],turn:null,settings:{reminders:[7,3,1,0]},agenda:{}};save();toast('Dati locali cancellati')}};
let installPrompt;$('installBtn').onclick=async()=>{if(installPrompt){installPrompt.prompt();installPrompt=null}};window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('installBtn').classList.remove('hidden')});
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
[7,3,1,0].forEach(n=>{let el=$('reminder'+n);if(el)el.checked=(db.settings.reminders||[7,3,1,0]).includes(n)});
const savedCloudConfig=cloudConfig();if($('sbUrl'))$('sbUrl').value=savedCloudConfig.url||'';if($('sbKey'))$('sbKey').value=savedCloudConfig.key||'';render();checkReminders();setInterval(checkReminders,60*60*1000);restoreCloudSession();
