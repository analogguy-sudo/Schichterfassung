const authUrl=new URL(window.location.href), authHash=new URLSearchParams(authUrl.hash.slice(1));
const authLink={type:authHash.get('type')||authUrl.searchParams.get('type')||'',tokenHash:authUrl.searchParams.get('token_hash'),error:authHash.get('error')||authUrl.searchParams.get('error'),hasTokens:!!authHash.get('access_token')};
let authReady=false,needsPasswordSetup=false,authBooting=true,authGeneration=0,authNotice='',initialSetup=['invite','recovery'].includes(authLink.type)&&(authLink.hasTokens||!!authLink.tokenHash)?authLink.type:'';
let awaitingLinkConfirmation=!!authLink.tokenHash;
const AUTH_REDIRECT_URL='https://analogguy-sudo.github.io/Schichterfassung/';
const $=s=>document.querySelector(s), form=$('#entryForm'), TYPES={shift:'Schicht',office:'Büro',rest:'Ruhe',vacation:'Urlaub',sick:'Krank',dispo:'Dispo-Tag'};
function authErrorText(error){const message=String(error?.message||'').toLowerCase();if(error?.code==='over_email_send_rate_limit'||message.includes('email rate limit exceeded'))return 'Es wurden gerade zu viele E-Mails angefordert. Bitte warte etwas und versuche es später erneut.';if(error?.code==='email_address_not_authorized'||message.includes('email address not authorized'))return 'An diese Adresse kann gerade keine E-Mail gesendet werden. Bitte wende dich an die Person, die dich zur App eingeladen hat.';return error?.message||'Anmeldung fehlgeschlagen. Bitte versuche es erneut.'}
const today=new Date(), dateISO=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const monthFmt=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric'}), dayFmt=new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'2-digit',month:'2-digit'}), longDayFmt=new Intl.DateTimeFormat('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
let cursor=new Date(today.getFullYear(),today.getMonth(),1), entries=[], user=null, supa=null, authMode='login', editingId=null, selectedDate=null, dayPanelMode='form';
const config=window.SCHICHTPLAN_CONFIG||{};
if(window.supabase?.createClient&&config.url&&config.publishableKey&&!config.url.includes('DEIN_')&&!config.publishableKey.includes('DEIN_')){supa=window.supabase.createClient(config.url,config.publishableKey,{auth:{detectSessionInUrl:true,flowType:'implicit',persistSession:true,autoRefreshToken:true}});}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),4000)}
function showMode(){
 window.schichtFriends?.setSession(supa,authReady&&!needsPasswordSetup?user:null,entries);
 const ready=!!(supa&&user&&authReady&&!needsPasswordSetup&&!awaitingLinkConfirmation);
 window.schichtCommute?.setSession(supa,ready?user:null);
 $('#appContent').hidden=!ready;$('#authGate').hidden=ready||!authReady;
 if($('#appMenu')){
  $('#openFriends').hidden=!ready;$('#openCalendar').hidden=!ready;
  if($('#openAnnual'))$('#openAnnual').hidden=!ready;
  if(!ready){$('#annualDialog')?.close();$('#friendsDialog').close();$('#calendarDialog').close();$('#appMenu').open=false;}
 }
 $('#storageStatus').textContent=ready?'Angemeldet':user&&needsPasswordSetup?'Konto einrichten':authReady?'Bitte anmelden':'Anmeldung wird geprüft…';
 $('.status-dot').classList.toggle('online',ready);
 $('#authButton').textContent=user?'Abmelden':'Anmelden';$('#authButton').disabled=!supa||!authReady;
 $('#shareFeed').hidden=!ready;$('#copyFeed').hidden=!ready;$('#rotateFeed').hidden=!ready;
 if(!ready){feedUrl='';feedState='';}renderFeed();
 $('#passwordSetupForm').hidden=!(user&&needsPasswordSetup);
 $('#gateLogin').textContent=awaitingLinkConfirmation?'Passwort festlegen':'Anmelden';
 $('#gateLogin').hidden=!!(user&&needsPasswordSetup);$('#gateLogin').disabled=!supa||!authReady;
 $('#gateTitle').textContent=user&&needsPasswordSetup?'Dein Konto einrichten':'Deine Schichten. Dein Konto.';
 $('#gateMessage').textContent=awaitingLinkConfirmation?'Klicke auf „Passwort festlegen“, um deinen E-Mail-Link zu bestätigen und dein Passwort einzurichten.':authNotice||(user&&needsPasswordSetup?'Deine E-Mail ist bestätigt. Lege jetzt dein persönliches Passwort fest.':!supa?'Die Anmeldung ist gerade nicht verfügbar. Bitte lade die Seite erneut.':!authReady?'Deine Anmeldung wird geprüft…':'Melde dich an, um deinen persönlichen Kalender und dein Stundenkonto zu öffnen.');
}
const VIEW_DIALOGS=['annualDialog','friendsDialog','calendarDialog'],VIEW_MAX_AGE=12*3600000;let viewRestoredFor=null;
function saveView(){if(!user||!authReady||needsPasswordSetup||viewRestoredFor!==user.id)return;try{localStorage.setItem(`schichtplan.view.${user.id}`,JSON.stringify({month:dateISO(cursor),day:selectedDate,dialog:VIEW_DIALOGS.find(id=>$('#'+id)?.open)||'',scroll:Math.round(window.scrollY||0),at:Date.now()}));}catch{}}
function restoreView(){
 const owner=user.id;viewRestoredFor=owner;let view=null;
 try{view=JSON.parse(localStorage.getItem(`schichtplan.view.${owner}`)||'null');}catch{}
 if(!view||!(Date.now()-view.at<VIEW_MAX_AGE)||!/^\d{4}-\d{2}-\d{2}$/.test(view.month||''))return;
 const month=new Date(`${view.month}T12:00:00`);cursor=new Date(month.getFullYear(),month.getMonth(),1);
 if(/^\d{4}-\d{2}-\d{2}$/.test(view.day||'')){resetEntryForm(view.day);selectedDate=view.day;dayPanelMode=entries.some(e=>e.start_date<=view.day&&e.end_date>=view.day)?'details':'form';}
 render();
 if(VIEW_DIALOGS.includes(view.dialog))$('#'+view.dialog)?.showModal();
 if(view.dialog==='calendarDialog')loadFeed();
 saveView();
 if(view.scroll)window.requestAnimationFrame?.(()=>window.scrollTo?.(0,view.scroll));
}
function pendingSetup(userId){try{return sessionStorage.getItem(`schichtplan.setup.${userId}`)==='pending'}catch{return false}}
function markSetup(userId,pending){try{if(pending)sessionStorage.setItem(`schichtplan.setup.${userId}`,'pending');else sessionStorage.removeItem(`schichtplan.setup.${userId}`)}catch{}}
function cleanAuthUrl(){
 const url=new URL(window.location.href);
 for(const name of ['token_hash','type','code','error','error_code','error_description'])url.searchParams.delete(name);
 if(authLink.hasTokens||authLink.error||authLink.type)url.hash='';
 window.history.replaceState({},document.title,url.pathname+url.search+url.hash);
}
function failAuth(message){authGeneration++;user=null;entries=[];editingId=null;needsPasswordSetup=false;authReady=true;authNotice=message;render();showMode();}
async function resolveAuthSession(session){
 const generation=++authGeneration;authReady=false;showMode();
 if(!session?.access_token){user=null;entries=[];editingId=null;needsPasswordSetup=false;authReady=true;render();showMode();return;}
 const {data,error}=await supa.auth.getUser(session.access_token);
 if(generation!==authGeneration)return;
 if(error||!data?.user){failAuth('Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.');return;}
 const nextUser=data.user;
 if(user?.id!==nextUser.id){entries=[];selectedDate=null;resetEntryForm();}
 user=nextUser;needsPasswordSetup=!!initialSetup||pendingSetup(user.id);initialSetup='';
 if(needsPasswordSetup)markSetup(user.id,true);
 authReady=true;authNotice='';
 if(needsPasswordSetup){entries=[];render();showMode();}else await loadEntries();
}
async function initializeAuth(confirmLink=false){
 if(awaitingLinkConfirmation&&!confirmLink){authReady=true;showMode();return;}
 awaitingLinkConfirmation=false;
 if(!supa){authBooting=false;failAuth('Die Anmeldung ist gerade nicht verfügbar. Bitte lade die Seite erneut.');return;}
 try{
  if(authLink.error)throw new Error('invalid_auth_link');
  if(authLink.tokenHash){
   if(!['invite','recovery','signup','email','magiclink'].includes(authLink.type))throw new Error('invalid_auth_link');
   const {error}=await supa.auth.verifyOtp({token_hash:authLink.tokenHash,type:authLink.type});if(error)throw error;
  }
  const {data,error}=await supa.auth.getSession();if(error)throw error;
  if(initialSetup&&!data.session)throw new Error('invalid_auth_link');
  authBooting=false;await resolveAuthSession(data.session);
 }catch{authBooting=false;failAuth('Der Einladungs- oder Bestätigungslink ist ungültig oder abgelaufen. Öffne den neuesten Link aus deiner E-Mail. Wenn du bereits ein Passwort hast, kannst du dich direkt anmelden.');}
 finally{if(authLink.hasTokens||authLink.tokenHash||authLink.error)cleanAuthUrl();}
}
const shortDate=iso=>`${iso.slice(8,10)}.${iso.slice(5,7)}.`;
function dateSpan(e){return e.start_date===e.end_date?`${shortDate(e.start_date)}${e.start_date.slice(0,4)}`:`${shortDate(e.start_date)}–${shortDate(e.end_date)}${e.end_date.slice(0,4)}`}
// Mehrtägige Einträge erscheinen in der Liste als eine Zeile je Tag im angezeigten Zeitraum.
function listRows(list,from,to){const rows=[];for(const e of list){if(e.start_date===e.end_date){rows.push({e,day:e.start_date,index:1,count:1});continue;}const count=Math.round((new Date(`${e.end_date}T12:00:00`)-new Date(`${e.start_date}T12:00:00`))/86400000)+1,d=new Date(`${e.start_date}T12:00:00`);for(let i=1;i<=count;i++,d.setDate(d.getDate()+1)){const day=dateISO(d);if(day>=from&&day<=to)rows.push({e,day,index:i,count});}}return rows.sort((a,b)=>a.day.localeCompare(b.day)||(a.e.start_time||'').localeCompare(b.e.start_time||''));}
function mins(e){if(PAID_DAY_KINDS.includes(e.kind))return paidDayMinutes(e,e.start_date,e.end_date);const start=e.actual_start||e.start_time,end=e.actual_end||e.end_time;if(!start||!end)return 0;let [h,m]=start.split(':').map(Number),[eh,em]=end.split(':').map(Number),v=eh*60+em-(h*60+m);if(v<=0)v+=1440;return Math.max(0,v-Number(e.break_minutes||0));}
const STANDARD_DAY_MINUTES=7*60+48, DEFAULT_ANNUAL_HOURS=2036, PAID_DAY_KINDS=['dispo','vacation','sick'];
function paidDayMinutes(entry,from,to){
 const start=entry.start_date>from?entry.start_date:from,end=entry.end_date<to?entry.end_date:to;
 if(start>end)return 0;
 const first=Date.parse(`${start}T00:00:00Z`),days=Math.round((Date.parse(`${end}T00:00:00Z`)-first)/86400000)+1;
 if(entry.kind==='sick')return days*Number(entry.sick_daily_minutes||0);
 if(entry.kind==='dispo')return days*STANDARD_DAY_MINUTES;
 let weekdays=Math.floor(days/7)*5;
 for(let i=0;i<days%7;i++){const weekday=new Date(first+i*86400000).getUTCDay();if(weekday!==0&&weekday!==6)weekdays++;}
 return weekdays*STANDARD_DAY_MINUTES;
}
function creditedMinutes(entry,from,to){
 if(PAID_DAY_KINDS.includes(entry.kind))return paidDayMinutes(entry,from,to);
 return ['shift','office'].includes(entry.kind)&&entry.start_date>=from&&entry.start_date<=to?mins(entry):0;
}
function holidaySettings(){
 const value=user?.user_metadata?.holiday_settings;
 return value&&window.SchichtHolidays&&Object.hasOwn(window.SchichtHolidays.states,value.state)?{state:value.state,assumption:!!value.assumption,augsburg:!!value.augsburg,corpusChristi:!!value.corpusChristi}:{state:''};
}
function holidayCredits(from,to){const settings=holidaySettings();return window.SchichtHolidays?.credits(entries,from,to,settings.state,settings)||[];}
function totalCredit(from,to){return entries.reduce((sum,e)=>sum+creditedMinutes(e,from,to),0)+holidayCredits(from,to).reduce((sum,h)=>sum+h.minutes,0);}
function updateHolidayOptions(){
 const state=$('#holidayState').value;
 $('#holidayBavaria').hidden=state!=='BY';$('#holidayCorpus').hidden=!['SN','TH'].includes(state);
}
function renderHolidaySettings(year){
 const settings=holidaySettings(),form=$('#holidaySettingsForm');
 if(!form.contains(document.activeElement)){
  $('#holidayState').value=settings.state;$('#localAssumption').checked=!!settings.assumption;$('#localAugsburg').checked=!!settings.augsburg;$('#localCorpus').checked=!!settings.corpusChristi;updateHolidayOptions();
 }
 $('#holidayStateHint').textContent=settings.state?`Gespeichert für dein Konto: ${window.SchichtHolidays.states[settings.state]}. Gutschrift bei Ruhe oder Arbeit, auch wenn der Dienst am Vorabend beginnt. Urlaub und Krank schließen den Zuschlag am jeweiligen Tag aus.`:'Bitte wähle dein Bundesland. Bis zum Speichern werden keine automatischen Feiertagsstunden angerechnet.';
 const rows=holidayCredits(`${year}-01-01`,`${year}-12-31`);
 const list=$('#holidayYearList');list.replaceChildren();
 if(!window.SchichtHolidays.supported(year)){const p=document.createElement('p');p.textContent=`Feiertagsregeln sind für ${window.SchichtHolidays.MIN_YEAR} bis ${window.SchichtHolidays.MAX_YEAR} hinterlegt.`;list.append(p);return;}
 for(const h of rows){const row=document.createElement('li');row.innerHTML=`<div><b>${escapeHtml(h.name)}</b><span>${escapeHtml(dayFmt.format(new Date(h.date+'T12:00:00')))} · ${escapeHtml(h.reason)}</span></div><strong>${h.minutes?'+7:48':'0:00'}</strong>`;list.append(row);}
}
async function saveHolidaySettings(event){
 event.preventDefault();const button=$('#saveHolidaySettings');button.disabled=true;
 try{requireAccount();const state=$('#holidayState').value;if(!Object.hasOwn(window.SchichtHolidays.states,state))throw Error('Bitte ein Bundesland auswählen.');const settings={state,assumption:state==='BY'&&$('#localAssumption').checked,augsburg:state==='BY'&&$('#localAugsburg').checked,corpusChristi:['SN','TH'].includes(state)&&$('#localCorpus').checked};const owner=user.id,{data:current,error:readError}=await supa.auth.getUser();if(readError)throw readError;if(user?.id!==owner||current.user?.id!==owner)throw Error('Bitte erneut anmelden.');const {data,error}=await supa.auth.updateUser({data:{holiday_settings:settings}});if(error)throw error;if(user?.id!==owner)return;user=data.user;button.blur();render();toast('Bundesland und Feiertagsregeln gespeichert.');}catch(error){toast(error.message);}finally{button.disabled=false;}
}
function renderHolidayDayHint(){
 const hint=$('#holidayDayHint');if(!hint)return;const day=selectedDate||form.elements.date.value,credit=holidayCredits(day,day)[0];
 hint.hidden=!credit;hint.textContent=credit?`${credit.name}: ${credit.minutes?'+7 h 48 min Feiertagsgutschrift':credit.reason+' · keine zusätzliche Feiertagsgutschrift'}`:'';
}
function annualOpening(year){
 const manual=user?.user_metadata?.annual_opening_minutes?.[year];
 if(Number.isInteger(manual))return Math.max(-2400,manual);
 const years=entries.map(e=>Number(e.start_date.slice(0,4)));
 if(!years.length||year<=Math.min(...years)||year>Math.max(...years)+1)return 0;
 if(!entries.some(e=>e.start_date<=`${year-1}-12-31`&&e.end_date>=`${year-1}-01-01`))return 0;
 return Math.max(-2400,annualClosing(year-1));
}
function annualClosing(year){return annualOpening(year)+totalCredit(`${year}-01-01`,`${year}-12-31`)-Math.round(annualHours(year)*60);}
function signedMinutes(v){return `${v<0?'−':v>0?'+':''}${fmtM(Math.abs(v))}`;}
function parseHoursMinutes(value){const m=String(value).trim().replace('−','-').match(/^([+-]?)(\d{1,5}):([0-5]\d)$/);return m?(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3])):null;}
function hoursMinutes(v){return `${v<0?'-':''}${Math.floor(Math.abs(v)/60)}:${String(Math.abs(v)%60).padStart(2,'0')}`;}
function annualHours(year){
 const value=user?.user_metadata?.annual_targets?.[year];
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=10000?value:DEFAULT_ANNUAL_HOURS;
}
// Urlaubstage: Montag bis Freitag ohne gesetzliche Feiertage, wie bei der Stundengutschrift. Bis heute = genommen, danach = geplant.
function vacationDays(year){
 const from=`${year}-01-01`,to=`${year}-12-31`,today=dateISO(new Date()),settings=holidaySettings(),api=window.SchichtHolidays;
 const holidays=new Set(api&&settings.state&&api.supported(year)?api.dates(year,settings.state,settings).map(h=>h.date):[]),days=new Set();
 for(const e of entries){if(e.kind!=='vacation'||e.start_date>to||e.end_date<from)continue;const d=new Date(`${e.start_date<from?from:e.start_date}T12:00:00`),end=e.end_date>to?to:e.end_date;while(dateISO(d)<=end){const iso=dateISO(d),wd=d.getDay();if(wd>0&&wd<6&&!holidays.has(iso))days.add(iso);d.setDate(d.getDate()+1);}}
 let taken=0;for(const day of days)if(day<=today)taken++;
 return {taken,planned:days.size-taken};
}
function vacationAllowance(year){const v=user?.user_metadata?.vacation_days?.[year];return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=366?v:null;}
const fmtDays=n=>`${String(n).replace('.',',')} ${n===1?'Tag':'Tage'}`;
function renderVacation(year){
 const {taken,planned}=vacationDays(year),allowance=vacationAllowance(year);
 $('#vacationYear').textContent=`Urlaub ${year}`;$('#vacationFormYear').textContent=year;
 if(allowance===null){$('#vacationRest').textContent=fmtDays(taken+planned);$('#vacationNote').textContent=`Genommen ${taken} · geplant ${planned}. Trage unten deinen Jahresanspruch ein, dann siehst du den Rest.`;}
 else{const rest=allowance-taken-planned;$('#vacationRest').textContent=rest<0?`${fmtDays(-rest)} zu viel`:`${fmtDays(rest)} übrig`;$('#vacationNote').textContent=`Anspruch ${String(allowance).replace('.',',')} · genommen ${taken} · geplant ${planned}`;}
 $('#vacationRest').classList.toggle('negative',allowance!==null&&allowance-taken-planned<0);
 const input=$('#vacationAllowance');if(document.activeElement!==input){input.value=allowance??'';input.dataset.year=String(year);}
}
async function saveVacation(event){
 event.preventDefault();if(!supa||!user||!authReady||needsPasswordSetup){toast('Bitte zuerst anmelden.');return;}
 const input=$('#vacationAllowance'),button=$('#saveVacation'),year=Number(input.dataset.year),raw=input.value.trim(),days=Number(raw.replace(',','.'));
 if(!raw||!Number.isFinite(days)||days<0||days>366||!Number.isInteger(year)){toast('Bitte einen Urlaubsanspruch zwischen 0 und 366 Tagen eingeben.');return;}
 button.disabled=true;
 try{const owner=user.id,{data:current,error:readError}=await supa.auth.getUser();if(readError)throw readError;if(user?.id!==owner||current.user?.id!==owner)throw Error('Bitte melde dich erneut an.');
  const {data,error}=await supa.auth.updateUser({data:{vacation_days:{...(current.user.user_metadata?.vacation_days||{}),[year]:Math.round(days*2)/2}}});if(error)throw error;user=data.user;input.blur();renderAnnual();toast(`Urlaubsanspruch für ${year} gespeichert.`);
 }catch(error){toast('Urlaubsanspruch nicht gespeichert: '+error.message)}finally{button.disabled=false;}
}
function renderAnnual(){
 $('#holidaySetupNotice').hidden=!!holidaySettings().state;
 const year=cursor.getFullYear(),from=`${year}-01-01`,to=`${year}-12-31`,cutoff=dateISO(new Date()),target=Math.round(annualHours(year)*60),credited=totalCredit(from,to),opening=annualOpening(year),balance=opening+credited-target;
 $('#annualTitle').textContent=`Jahresübersicht ${year}`;
 $('#annualTargetDisplay').textContent=fmtM(target);
 $('#annualBalance').textContent=signedMinutes(balance);
 $('#annualBalance').classList.toggle('positive',balance>=0);
 $('#annualToday').textContent=fmtM(totalCredit(from,cutoff<to?cutoff:to));
 $('#annualTodayLabel').textContent=year>new Date().getFullYear()?'Bis heute (Jahr noch nicht begonnen)':year<new Date().getFullYear()?`Erfasst bis 31.12.${year}`:`Erfasst bis ${longDayFmt.format(new Date())}`;
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);const plannedFrom=dateISO(tomorrow)>from?dateISO(tomorrow):from,planned=plannedFrom<=to&&cutoff>=from?totalCredit(plannedFrom,to):0;
 $('#annualTodayNote').textContent=`Geplant ab morgen: ${fmtM(planned)}. Änderungen an künftigen Einträgen wirken auf die Prognose.`;$('#annualTodayNote').hidden=!planned;
 $('#annualNextNote').textContent=`Begrenzt auf −40 h. Rechnerisch: ${signedMinutes(balance)}.`;$('#annualNextNote').hidden=balance>=-2400;
 $('#annualOpeningDisplay').textContent=signedMinutes(opening);
 $('#annualNext').textContent=signedMinutes(Math.max(-2400,balance));
 $('#annualTargetYear').textContent=year;
 const input=$('#annualTarget');if(document.activeElement!==input){input.value=annualHours(year);input.dataset.year=String(year);}
 if(document.activeElement!==$('#openingBalance'))$('#openingBalance').value=hoursMinutes(opening);
 $('#annualStorageHint').textContent='Die Prognose enthält nur eingetragene Dienste und die dazugehörigen Feiertagsgutschriften. Fehlende Tage und offene Krankgutschriften können den Saldo noch ändern.';renderHolidaySettings(year);renderVacation(year);
 $('#sickMissingHint').textContent=entries.some(e=>e.kind==='sick'&&e.sick_daily_minutes==null&&e.start_date<=to&&e.end_date>=from)?'Achtung: Bei Kranktagen fehlt noch die Zeit der ursprünglichen Schicht. Diese Tage zählen vorerst mit 0 Stunden.':'';
}
async function saveOpening(event){
 event.preventDefault();try{requireAccount();const year=cursor.getFullYear(),v=parseHoursMinutes($('#openingBalance').value);if(v===null)throw Error('Bitte Stunden:Minuten eingeben, z. B. -40:00.');const owner=user.id,{data:current,error:readError}=await supa.auth.getUser();if(readError)throw readError;if(user?.id!==owner||current.user?.id!==owner)throw Error('Bitte erneut anmelden.');const {data,error}=await supa.auth.updateUser({data:{annual_opening_minutes:{...(current.user.user_metadata?.annual_opening_minutes||{}),[year]:Math.max(-2400,v)}}});if(error)throw error;user=data.user;render();toast('Startsaldo gespeichert. Minusstunden sind auf −40:00 begrenzt.');}catch(e){toast(e.message);}
}
async function saveAnnualTarget(event){
 event.preventDefault();if(!supa||!user||!authReady||needsPasswordSetup){toast('Bitte zuerst anmelden.');return;}const input=$('#annualTarget'),button=$('#saveAnnualTarget'),year=Number(input.dataset.year),raw=input.value.trim(),hours=Number(raw.replace(',','.'));
 if(!raw||!Number.isFinite(hours)||hours<0||hours>10000||!Number.isInteger(year)){toast('Bitte ein Jahresziel zwischen 0 und 10000 Stunden eingeben.');return;}
 const normalized=Math.round(hours*100)/100;button.disabled=true;
 try{
  const owner=user.id,{data:current,error:readError}=await supa.auth.getUser();if(readError)throw readError;if(user?.id!==owner||current.user?.id!==owner)throw new Error('Bitte melde dich erneut an.');
   const {data,error}=await supa.auth.updateUser({data:{annual_targets:{...(current.user.user_metadata?.annual_targets||{}),[year]:normalized}}});
   if(error)throw error;user=data.user;
  input.blur();renderAnnual();toast(`Jahresziel für ${year} gespeichert.`);
 }catch(error){toast('Jahresziel nicht gespeichert: '+error.message)}finally{button.disabled=false;}
}
function fmtM(v){return `${Math.floor(v/60)} h ${String(v%60).padStart(2,'0')} min`}
function overlapsMonth(e){const monthStart=dateISO(new Date(cursor.getFullYear(),cursor.getMonth(),1)),monthEnd=dateISO(new Date(cursor.getFullYear(),cursor.getMonth()+1,0));return e.start_date<=monthEnd&&e.end_date>=monthStart}
function summary(e){if(e.kind==='shift')return `Schicht ${escapeHtml(e.shift_number||'')}`;if(e.kind==='office')return escapeHtml(e.title?.trim()||'Büro');return TYPES[e.kind]}
function escapeHtml(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Tage je Abwesenheitsart im Monat; mehrtägige Einträge zählen jeden Tag, jeder Tag nur einmal je Art.
const awayKinds=[['rest','Ruhe'],['vacation','Urlaub'],['dispo','Dispo'],['sick','Krank']];
function awayDays(list,from,to){const days=Object.fromEntries(awayKinds.map(([k])=>[k,new Set()]));for(const e of list){if(!days[e.kind])continue;const d=new Date(`${e.start_date<from?from:e.start_date}T12:00:00`),end=e.end_date>to?to:e.end_date;while(dateISO(d)<=end){days[e.kind].add(dateISO(d));d.setDate(d.getDate()+1);}}const parts=awayKinds.filter(([k])=>days[k].size).map(([k,l])=>`${days[k].size} ${l}`);return {total:awayKinds.reduce((n,[k])=>n+days[k].size,0),parts};}
function render(){const monthEntries=entries.filter(overlapsMonth).sort((a,b)=>a.start_date.localeCompare(b.start_date)||(a.start_time||'').localeCompare(b.start_time||'')),visibleEntries=(selectedDate?entries.filter(e=>e.start_date<=selectedDate&&e.end_date>=selectedDate):monthEntries).sort((a,b)=>a.start_date.localeCompare(b.start_date)||(a.start_time||'').localeCompare(b.start_time||''));$('#monthTitle').textContent=monthFmt.format(cursor);$('#listMonth').textContent=monthFmt.format(cursor);$('#entryListTitle').textContent=selectedDate?`Einträge am ${longDayFmt.format(new Date(`${selectedDate}T12:00:00`))}`:'Einträge';$('#clearDay').hidden=!selectedDate;$('#emptyMessage').textContent=selectedDate?'Für diesen Tag gibt es noch keine Einträge.':'Erfasse rechts deine erste Schicht oder Abwesenheit.';
 const monthFrom=dateISO(new Date(cursor.getFullYear(),cursor.getMonth(),1)),monthTo=dateISO(new Date(cursor.getFullYear(),cursor.getMonth()+1,0)),monthMinutes=totalCredit(monthFrom,monthTo);const shifts=monthEntries.filter(e=>e.kind==='shift');$('#statShifts').textContent=shifts.length;$('#statHours').innerHTML=`${Math.floor(monthMinutes/60)}<small> h ${String(monthMinutes%60).padStart(2,'0')} min</small>`;const away=awayDays(monthEntries,monthFrom,monthTo);$('#statAway').textContent=away.total;$('#statAwayFoot').textContent=away.total?away.parts.join(' · '):'Ruhe, Urlaub, Krank, Dispo';$('#statDeviations').textContent=monthEntries.filter(e=>e.actual_start||e.actual_end).length;
 const cal=$('#calendar');cal.innerHTML='';const first=new Date(cursor.getFullYear(),cursor.getMonth(),1),off=(first.getDay()+6)%7,start=new Date(cursor.getFullYear(),cursor.getMonth(),1-off);
 for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const iso=dateISO(d),cell=document.createElement('button'),dayEntries=entries.filter(e=>e.start_date<=iso&&e.end_date>=iso);cell.type='button';cell.className='day'+(d.getMonth()!==cursor.getMonth()?' dim':'')+(iso===dateISO(today)?' today':'')+(iso===selectedDate?' selected':'');cell.setAttribute('aria-pressed',String(iso===selectedDate));const holiday=window.SchichtHolidays?.dates(d.getFullYear(),holidaySettings().state,holidaySettings()).find(h=>h.date===iso);if(holiday){cell.classList.add('public-holiday');cell.title=holiday.name;}cell.setAttribute('aria-label',`${longDayFmt.format(d)}${holiday?`, ${holiday.name}`:''}${dayEntries.length?`, ${dayEntries.length} Einträge`:''}`);cell.innerHTML=`<span>${d.getDate()}</span><div class="marks">${[...new Set(dayEntries.map(e=>e.kind))].map(k=>`<i class="dot ${k}"></i>`).join('')}</div>`;cell.onclick=()=>openDay(iso);cal.append(cell);}
 const list=$('#entryList');list.innerHTML='';$('#emptyState').style.display=visibleEntries.length?'none':'flex';const monthStart=dateISO(new Date(cursor.getFullYear(),cursor.getMonth(),1)),monthEnd=dateISO(new Date(cursor.getFullYear(),cursor.getMonth()+1,0));for(const {e,day,index,count} of listRows(visibleEntries,selectedDate||monthStart,selectedDate||monthEnd)){const dt=new Date(`${day}T12:00:00`),timed=['shift','office'].includes(e.kind),multi=count>1,time=timed?`${e.actual_start||e.start_time||'—'}–${e.actual_end||e.end_time||'—'}`:multi?`Tag ${index} von ${count} · ${dateSpan(e)}`:'Ganztägig',dayMinutes=multi?creditedMinutes(e,day,day):mins(e),length=timed||PAID_DAY_KINDS.includes(e.kind)?(multi&&!dayMinutes?'—':fmtM(dayMinutes)):'',whole=multi?' (ganzer Zeitraum)':'';const row=document.createElement('div');row.className='entry-row';row.innerHTML=`<div class="entry-date"><b>${String(dt.getDate()).padStart(2,'0')}</b><br>${dayFmt.format(dt).split(' ')[0].toUpperCase()}</div><div class="entry-info"><b>${summary(e)}</b><span>${multi?time:`${dateSpan(e)} · ${time}`}</span></div><span class="entry-kind ${e.kind}">${TYPES[e.kind]}</span><span class="entry-length">${length}</span><button class="edit" type="button" aria-label="Eintrag bearbeiten${whole}" title="Eintrag bearbeiten${whole}">✎</button><button class="delete" type="button" aria-label="Eintrag löschen${whole}" title="Eintrag löschen${whole}">×</button>`;row.querySelector('.edit').onclick=()=>editEntry(e.id);row.querySelector('.delete').onclick=()=>removeEntry(e.id);list.append(row);}renderDayPanel();renderAnnual();renderUndo();saveView();}
function openDay(date){
 resetEntryForm(date);
 selectedDate=date;
 const day=new Date(`${date}T12:00:00`);
 cursor=new Date(day.getFullYear(),day.getMonth(),1);
 dayPanelMode=entries.some(e=>e.start_date<=date&&e.end_date>=date)?'details':'form';
 render();
 if(window.matchMedia('(max-width: 780px)').matches)document.querySelector('.form-panel').scrollIntoView({behavior:'smooth',block:'start'});
}
function renderDayPanel(){
 renderHolidayDayHint();
 let panel=$('#dayDetails');
 if(!panel){panel=document.createElement('div');panel.id='dayDetails';form.before(panel);}
 const details=!!selectedDate&&dayPanelMode==='details';
 panel.hidden=!details;
 form.hidden=details;
 document.querySelector('.form-panel .plus').hidden=details;
 document.querySelector('.form-panel .eyebrow').textContent=details?'TAGESANSICHT':editingId?'EINTRAG BEARBEITEN':'NEU EINTRAGEN';
 $('#formTitle').textContent=details?longDayFmt.format(new Date(`${selectedDate}T12:00:00`)):editingId?'Eintrag bearbeiten':'Eintrag erfassen';
 if(!details)return;
 const dayEntries=entries.filter(e=>e.start_date<=selectedDate&&e.end_date>=selectedDate).sort((a,b)=>(a.start_time||'').localeCompare(b.start_time||''));
 panel.replaceChildren();
 for(const e of dayEntries){
  const timed=['shift','office'].includes(e.kind),card=document.createElement('section');
  card.className='day-entry-card';
  const fields=[['Datum',dateSpan(e)]];
  if(timed){
   fields.push(['Dienstzeit',`${e.start_time?.slice(0,5)||'—'}–${e.end_time?.slice(0,5)||'—'}`],['Pause',e.break_minutes?`${e.break_minutes} Minuten`:'Keine Pause'],['Dienstlänge',fmtM(mins(e))]);
   if(e.actual_start||e.actual_end)fields.push(['Tatsächliche Zeit',`${(e.actual_start||e.start_time)?.slice(0,5)||'—'}–${(e.actual_end||e.end_time)?.slice(0,5)||'—'}`]);
  }else{fields.push(['Dauer','Ganztägig']);if(PAID_DAY_KINDS.includes(e.kind))fields.push(['Anrechnung',fmtM(mins(e))]);}
  card.innerHTML=`<span class="entry-kind ${escapeHtml(e.kind)}">${escapeHtml(TYPES[e.kind]||'Eintrag')}</span><h3>${summary(e)}</h3><dl>${fields.map(([label,value])=>`<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl><button class="secondary day-edit" type="button">Bearbeiten</button>`;
  card.querySelector('.day-edit').onclick=()=>editEntry(e.id);
  panel.append(card);
 }
 if(!dayEntries.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='Für diesen Tag gibt es noch keine Einträge.';panel.append(empty);}
 const add=document.createElement('button');add.type='button';add.className='secondary day-add';add.textContent='Weiteren Eintrag hinzufügen';
 add.onclick=()=>{resetEntryForm(selectedDate);renderDayPanel();};panel.append(add);
}
function resetEntryForm(startDate=dateISO(today)){dayPanelMode='form';editingId=null;form.reset();form.elements.date.value=startDate;form.elements.endDate.value=startDate;$('#formTitle').textContent='Eintrag erfassen';$('#saveEntry').innerHTML='Eintrag speichern <span>↗</span>';$('#cancelEdit').hidden=true;form.elements.kind.disabled=false;updateFields();}
function editEntry(id){const e=entries.find(x=>x.id===id);if(!e)return;dayPanelMode='form';editingId=id;form.elements.kind.value=e.kind;form.elements.number.value=e.shift_number||'';form.elements.officeTitle.value=e.title||'';form.elements.date.value=e.start_date;form.elements.endDate.value=e.end_date;form.elements.start.value=e.start_time||'';form.elements.end.value=e.end_time||'';form.elements.breakMinutes.value=String(e.break_minutes||0);form.elements.actualStart.value=e.actual_start||'';form.elements.actualEnd.value=e.actual_end||'';updateFields();$('#formTitle').textContent='Eintrag bearbeiten';$('#saveEntry').innerHTML='Änderungen speichern <span>↗</span>';$('#cancelEdit').hidden=false;form.elements.kind.disabled=false;form.elements.sickCredit.value=e.sick_daily_minutes==null?'':hoursMinutes(e.sick_daily_minutes);updateFields();renderDayPanel();document.querySelector('.form-panel').scrollIntoView({behavior:'smooth',block:'start'});}
function updateFields(){const kind=$('#kind').value;$('#dayCreditHint').hidden=!PAID_DAY_KINDS.includes(kind);$('#sickCreditWrap').hidden=kind!=='sick';form.elements.sickCredit.required=kind==='sick';$('#holidayWrap').hidden=true;$('#dayCreditHint').textContent=kind==='sick'?'Krank: Die Zeit der ursprünglichen Schicht wird für jeden eingetragenen Tag gutgeschrieben, auch am Wochenende. Bei unterschiedlichen Zeiten bitte einzelne Tage erfassen.':`${TYPES[kind]}: ${kind==='dispo'?'Pro eingetragenem Kalendertag':'Montag bis Freitag pro Tag'} werden 7 h 48 min angerechnet.`;const timed=kind==='shift'||kind==='office',multi=['vacation','sick','rest'].includes(kind);$('#numberWrap').hidden=kind!=='shift';$('#officeTitleWrap').hidden=kind!=='office';$('#timedFields').hidden=!timed;$('#breakWrap').hidden=kind==='shift'?false:kind!=='office';$('#deviationWrap').hidden=kind!=='shift';$('#endDateWrap').hidden=!multi;form.elements.number.required=kind==='shift';form.elements.start.required=timed;form.elements.end.required=timed;form.elements.endDate.required=multi;if(multi&&(!form.elements.endDate.value||form.elements.endDate.value<form.elements.date.value))form.elements.endDate.value=form.elements.date.value;}
async function loadEntries(){
 const owner=user?.id;
 if(!supa||!owner||!authReady||needsPasswordSetup){entries=[];render();showMode();return;}
 const {data,error}=await supa.from('entries').select('*').order('start_date');
 if(user?.id!==owner||!authReady||needsPasswordSetup)return;
 if(error){entries=[];toast('Einträge konnten nicht geladen werden: '+error.message)}else entries=data||[];
 render();showMode();
 if(!error&&user?.id===owner&&viewRestoredFor!==owner)restoreView();
}
function requireAccount(){if(!supa||!user||!authReady||needsPasswordSetup)throw new Error('Bitte zuerst anmelden.');}
async function saveEntry(entry){requireAccount();const {error}=await supa.from('entries').upsert(entry);if(error)throw error;await loadEntries();}
function readTrash(){try{return JSON.parse(sessionStorage.getItem(`schichtplan.trash.${user?.id}`)||'[]');}catch{return [];}}
function writeTrash(rows){sessionStorage.setItem(`schichtplan.trash.${user.id}`,JSON.stringify(rows));}
function renderUndo(){const box=$('#undoBar');if(!box)return;const rows=user?readTrash():[];box.hidden=!user||!rows.length;$('#undoCount').textContent=rows.length;}
async function removeEntry(id){
 try{requireAccount();const owner=user.id,entry=entries.find(e=>e.id===id);if(!entry)return;const {error}=await supa.from('entries').delete().eq('id',id);if(error)throw error;if(user?.id!==owner)return;writeTrash([...readTrash(),entry]);await loadEntries();renderUndo();toast('Eintrag gelöscht. Du kannst ihn unten wiederherstellen.');}catch(error){toast(error.message)}
}
async function undoDelete(){
 try{requireAccount();const owner=user.id,rows=readTrash(),entry=rows.at(-1);if(!entry)return;if(entry.user_id!==owner)throw Error('Dieser Eintrag gehört zu einem anderen Konto.');const {error}=await supa.from('entries').insert(entry);if(error)throw error;if(user?.id!==owner)return;writeTrash(rows.slice(0,-1));await loadEntries();toast('Eintrag wiederhergestellt.');}catch(e){toast('Wiederherstellen fehlgeschlagen: '+e.message);}
}
function localIcs(){
 const esc=v=>String(v||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;'),fmt=d=>d.replaceAll('-','');
 const ev=[];
 for(const e of entries){
  const lines=['BEGIN:VEVENT',`UID:${e.id}@schichterfassung`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}`,`SUMMARY:${esc(`${e.kind==='shift'?`Schicht ${e.shift_number}`.trim():e.kind==='office'?(e.title?.trim()||'Büro'):TYPES[e.kind]}${['shift','office'].includes(e.kind)?` · ${(e.actual_start||e.start_time).slice(0,5)}–${(e.actual_end||e.end_time).slice(0,5)}`:''}`)}`];
  if(['shift','office'].includes(e.kind)){
   const start=e.actual_start||e.start_time,end=e.actual_end||e.end_time;let ed=e.start_date;
   if(end<=start){const d=new Date(`${ed}T12:00:00`);d.setDate(d.getDate()+1);ed=dateISO(d);}
   lines.push(`DTSTART:${fmt(e.start_date)}T${start.replace(':','').slice(0,4)}00`,`DTEND:${fmt(ed)}T${end.replace(':','').slice(0,4)}00`);
   const desc=[`Pause: ${e.break_minutes||0} min`,...(e.actual_start||e.actual_end?['Abweichung vom Dienstauftrag']:[])].join('\n');
   lines.push(`DESCRIPTION:${esc(desc)}`);
  } else {
   const d=new Date(`${e.end_date}T12:00:00`);d.setDate(d.getDate()+1);
   lines.push(`DTSTART;VALUE=DATE:${fmt(e.start_date)}`,`DTEND;VALUE=DATE:${fmt(dateISO(d))}`);
  }
  lines.push('END:VEVENT');ev.push(lines.join('\r\n'));
 }
 return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Schichterfassung//DE\r\nCALSCALE:GREGORIAN\r\n${ev.join('\r\n')}\r\nEND:VCALENDAR\r\n`;
}
function downloadIcs(){const blob=new Blob([localIcs()],{type:'text/calendar;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='schichterfassung.ics';a.click();URL.revokeObjectURL(a.href)}
async function sha256(text){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')}
let feedUrl='',feedState='';
function feedLink(token){return `${config.url}/functions/v1/calendar-feed?token=${encodeURIComponent(token)}`}
function renderFeed(){
 const ready=!!feedUrl,elsewhere=feedState==='elsewhere';$('#shareFeed').disabled=!ready&&!elsewhere;$('#shareFeed').textContent=elsewhere?'Neuen Feed-Link erstellen':'Kalender teilen …';$('#copyFeed').disabled=!ready;
 $('#feedHint').textContent=feedState==='loading'?'Feed-Link wird geladen…':feedState==='elsewhere'?'Dein bisheriger Feed-Link ist nur auf einem anderen Gerät gespeichert. Erstelle hier einen neuen Link und teile ihn danach. Bestehende Abos musst du dann neu einrichten.':'Dein Feed-Link ist geheim. Wer den Link kennt, kann deinen Kalender lesen.';
}
async function createFeed(owner){const b=crypto.getRandomValues(new Uint8Array(32)),token=[...b].map(v=>v.toString(16).padStart(2,'0')).join('');const {error}=await supa.from('calendar_feeds').upsert({user_id:owner,token_hash:await sha256(token),token},{onConflict:'user_id'});if(error)throw error;return token;}
async function loadFeed(){
 if(!user||!supa)return;const owner=user.id,key=`schichtplan.feed.${owner}`;feedState='loading';renderFeed();
 try{
  const {data,error}=await supa.from('calendar_feeds').select('token,token_hash').eq('user_id',owner).maybeSingle();if(error)throw error;
  let token=data?.token||'';
  // Ältere Links liegen nur auf dem Gerät, das sie erstellt hat: dort einmalig ins Konto übernehmen.
  if(!token&&data){const local=localStorage.getItem(key);if(local&&await sha256(local)===data.token_hash){const {error:saveError}=await supa.from('calendar_feeds').update({token:local}).eq('user_id',owner);if(saveError)throw saveError;token=local;}}
  if(!data)token=await createFeed(owner);
  if(user?.id!==owner)return;
  if(token)localStorage.setItem(key,token);
  feedUrl=token?feedLink(token):'';feedState=token?'':'elsewhere';
 }catch(error){feedState='';toast('Feed-Link konnte nicht geladen werden: '+error.message);}
 renderFeed();
}
// Geteilte Links zeigen nur die Schichten, ohne Wegezeit-Termine und Wecker.
function feedShareText(){const link=`${feedUrl}&wege=0`;return `Abonniere meinen Schichtkalender:\n${link.replace(/^https:/,'webcal:')}\n\nFalls sich der Link nicht öffnet: iPhone-Einstellungen › Apps › Kalender › Kalenderaccounts › Account hinzufügen › Andere › Kalenderabo hinzufügen und diese Adresse einfügen:\n${link}`;}
async function shareFeed(){
 if(!feedUrl){if(feedState==='elsewhere')rotateFeed();return;}const text=feedShareText();
 if(navigator.share){try{await navigator.share({title:'Mein Schichtkalender',text});}catch(error){if(error?.name!=='AbortError')toast('Teilen nicht möglich: '+error.message);}return;}
 try{await navigator.clipboard.writeText(text);toast('Einladungstext mit Abo-Link kopiert.');}catch{toast('Kopieren nicht möglich. Bitte erneut versuchen.');}
}
async function copyFeed(){if(!feedUrl)return;try{await navigator.clipboard.writeText(feedUrl);toast('Privater Feed-Link kopiert.');}catch{toast('Kopieren nicht möglich. Bitte erneut versuchen.');}}
async function rotateFeed(){
 if(!user||!supa||!window.confirm('Neuen Feed-Link erstellen? Alle bisherigen Abos, auch bei anderen Personen, bekommen dann keine Einträge mehr und müssen neu eingerichtet werden.'))return;
 const owner=user.id;try{const token=await createFeed(owner);if(user?.id!==owner)return;localStorage.setItem(`schichtplan.feed.${owner}`,token);feedUrl=feedLink(token);feedState='';renderFeed();toast('Neuer Feed-Link erstellt. Tippe jetzt auf „Kalender teilen …“.');}catch(error){toast(error.message);}
}
form.elements.date.value=dateISO(today);form.elements.endDate.value=dateISO(today);$('#todayLabel').textContent=new Intl.DateTimeFormat('de-DE',{weekday:'long',day:'numeric',month:'long'}).format(today);updateFields();
$('#kind').onchange=()=>{const old=entries.find(e=>e.id===editingId);if($('#kind').value==='sick'&&old&&['shift','office'].includes(old.kind)){form.elements.sickCredit.value=hoursMinutes(mins({...old,actual_start:null,actual_end:null}));form.elements.endDate.value=old.start_date;}updateFields();};form.elements.date.onchange=()=>{if(!$('#endDateWrap').hidden&&!form.elements.endDate.value)form.elements.endDate.value=form.elements.date.value;renderHolidayDayHint();};$('#prevMonth').onclick=()=>{cursor.setMonth(cursor.getMonth()-1);selectedDate=null;render()};$('#nextMonth').onclick=()=>{cursor.setMonth(cursor.getMonth()+1);selectedDate=null;render()};$('#clearDay').onclick=()=>{selectedDate=null;render()};
form.onsubmit=async ev=>{ev.preventDefault();const wasEditing=!!editingId,d=new FormData(form),kind=d.get('kind'),timed=['shift','office'].includes(kind),dateRange=['rest','vacation','sick'].includes(kind),endDate=dateRange?(d.get('endDate')||d.get('date')):d.get('date');if(endDate<d.get('date')){toast('Das Enddatum muss nach dem Beginn liegen.');return}const sickCredit=kind==='sick'?parseHoursMinutes(d.get('sickCredit')):null;if(kind==='sick'&&(sickCredit===null||sickCredit<0||sickCredit>1440)){toast('Bitte ursprüngliche Schichtdauer als Stunden:Minuten eingeben, z. B. 8:07.');return;}const e={sick_daily_minutes:sickCredit,id:editingId||crypto.randomUUID(),kind,title:kind==='office'?d.get('officeTitle').trim():'',shift_number:d.get('number').trim(),start_date:d.get('date'),end_date:endDate,start_time:timed?d.get('start'):null,end_time:timed?d.get('end'):null,break_minutes:timed?Number(d.get('breakMinutes')):0,actual_start:kind==='shift'?(d.get('actualStart')||null):null,actual_end:kind==='shift'?(d.get('actualEnd')||null):null};const monthOf=date=>{const m=new Date(`${date}T12:00:00`);return [dateISO(new Date(m.getFullYear(),m.getMonth(),1)),dateISO(new Date(m.getFullYear(),m.getMonth()+1,0)),monthFmt.format(m)];},[mFrom,mTo,mName]=monthOf(e.start_date),monthBefore=totalCredit(mFrom,mTo);
 try{await saveEntry(e);cursor=new Date(`${e.start_date}T12:00:00`);cursor.setDate(1);resetEntryForm(e.start_date);selectedDate=e.start_date;dayPanelMode='details';render();const monthAfter=totalCredit(mFrom,mTo),diff=monthAfter-monthBefore;toast(`${wasEditing?'Änderungen gespeichert.':'Eintrag gespeichert.'} ${mName}: ${fmtM(monthAfter)} (${diff?signedMinutes(diff):'unverändert'})`)}catch(err){toast('Speichern fehlgeschlagen: '+err.message)}};
$('#annualTargetForm').onsubmit=saveAnnualTarget;$('#vacationForm').onsubmit=saveVacation;
$('#openHolidaySetup').onclick=()=>{try{requireAccount();$('#annualDialog').showModal();$('#holidayState').focus();}catch(error){toast(error.message);}};
$('#holidaySettingsForm').onsubmit=saveHolidaySettings;$('#holidayState').onchange=updateHolidayOptions;
$('#openingForm').onsubmit=saveOpening;$('#undoDelete').onclick=undoDelete;$('#annualPrev').onclick=()=>{cursor=new Date(cursor.getFullYear()-1,cursor.getMonth(),1);selectedDate=null;render();};$('#annualNextYear').onclick=()=>{cursor=new Date(cursor.getFullYear()+1,cursor.getMonth(),1);selectedDate=null;render();};
$('#cancelEdit').onclick=()=>{if(selectedDate)openDay(selectedDate);else{resetEntryForm();renderDayPanel();}};
$('#downloadIcs').onclick=downloadIcs;$('#shareFeed').onclick=shareFeed;$('#copyFeed').onclick=copyFeed;$('#rotateFeed').onclick=rotateFeed;
const dialog=$('#authDialog');
function setAuthMode(mode){
 authMode=mode;const signup=mode==='signup',reset=mode==='reset';
 $('#authTitle').textContent=reset?'Passwort zurücksetzen':signup?'Konto erstellen':'Anmelden';
 $('#authSubmit').textContent=reset?'Link anfordern':signup?'Konto erstellen':'Anmelden';
 $('#toggleAuth').textContent=signup?'Schon ein Konto? Anmelden':'Konto erstellen';
 // Konten gibt es nur per Einladung; Registrierungen sind im Supabase-Projekt abgeschaltet.
 $('#toggleAuth').hidden=true;$('#forgotPassword').textContent=reset?'Zurück zur Anmeldung':'Passwort vergessen?';
 $('#authPasswordWrap').hidden=reset;$('#authForm').elements.password.required=!reset;
 $('#authForm').elements.password.autocomplete=signup?'new-password':'current-password';
 $('#authHint').textContent=reset?'Du erhältst einen Link, über den du ein neues Passwort festlegen kannst.':signup?'Erstelle ein Konto und bestätige anschließend deine E-Mail. Bereits eingeladen? Öffne stattdessen den Link aus der Einladung.':'Melde dich mit deinem persönlichen Konto an. Die Schichterfassung ist nur mit Einladung nutzbar: Öffne zuerst den Einladungslink, um dein Passwort festzulegen.';
 $('#authError').hidden=true;
}
function openLogin(){if(!supa)return;setAuthMode('login');$('#authForm').reset();dialog.showModal();}
$('#gateLogin').onclick=()=>awaitingLinkConfirmation?initializeAuth(true):openLogin();
$('#authButton').onclick=async()=>{
 if(user){
  const oldUser=user.id;try{localStorage.removeItem(`schichtplan.view.${oldUser}`);}catch{}viewRestoredFor=null;authGeneration++;initialSetup='';user=null;entries=[];editingId=null;needsPasswordSetup=false;authNotice='';authReady=true;markSetup(oldUser,false);resetEntryForm();render();showMode();
  const {error}=await supa.auth.signOut();if(error){authNotice='Abmeldung nicht abgeschlossen. Bitte versuche es erneut.';showMode();}return;
 }
 openLogin();
};
$('#closeAuth').onclick=()=>dialog.close();
$('#toggleAuth').onclick=()=>setAuthMode(authMode==='login'?'signup':'login');
$('#forgotPassword').onclick=()=>setAuthMode(authMode==='reset'?'login':'reset');
$('#authForm').onsubmit=async event=>{
 event.preventDefault();const fields=new FormData(event.currentTarget),email=String(fields.get('email')||'').trim(),password=String(fields.get('password')||''),mode=authMode,button=$('#authSubmit');button.disabled=true;$('#authError').hidden=true;
 try{
  if(mode==='reset'){
   const {error}=await supa.auth.resetPasswordForEmail(email,{redirectTo:AUTH_REDIRECT_URL});if(error)throw error;
   $('#authError').textContent='Wenn für diese E-Mail ein Konto besteht, erhältst du einen Link zum Festlegen eines neuen Passworts.';$('#authError').hidden=false;return;
  }
  const result=mode==='login'?await supa.auth.signInWithPassword({email,password}):await supa.auth.signUp({email,password,options:{emailRedirectTo:AUTH_REDIRECT_URL}});
  if(result.error)throw result.error;
  if(!result.data.session){$('#authError').textContent='Prüfe dein E-Mail-Postfach und öffne den Bestätigungslink. Falls du bereits eingeladen wurdest, verwende den Einladungslink und lege dort dein Passwort fest – registriere dich nicht erneut.';$('#authError').hidden=false;return;}
  await resolveAuthSession(result.data.session);if(user)dialog.close();
 }catch(error){$('#authError').textContent=error?.code==='email_not_confirmed'?'Bitte öffne zuerst den Bestätigungs- oder Einladungslink aus deiner E-Mail. Eine Einladung wird über ihren Link abgeschlossen, nicht über „Konto erstellen“.':authErrorText(error);$('#authError').hidden=false;}
 finally{button.disabled=false;}
};
$('#passwordSetupForm').onsubmit=async event=>{
 event.preventDefault();const setupForm=event.currentTarget,fields=new FormData(setupForm),password=String(fields.get('password')||''),confirmation=String(fields.get('confirmation')||''),button=$('#savePassword');$('#setupError').hidden=true;
 if(password.length<8||password!==confirmation){$('#setupError').textContent=password.length<8?'Bitte mindestens 8 Zeichen verwenden.':'Die beiden Passwörter stimmen nicht überein.';$('#setupError').hidden=false;return;}
 if(!supa||!user||!needsPasswordSetup){failAuth('Bitte öffne deinen Einladungslink erneut.');return;}
 button.disabled=true;
 try{
  const {data,error}=await supa.auth.updateUser({password});if(error)throw error;
  if(!data.user||data.user.id!==user?.id)throw new Error('Bitte melde dich erneut an.');
  markSetup(data.user.id,false);initialSetup='';needsPasswordSetup=false;user=data.user;authReady=true;authNotice='';setupForm.reset();await loadEntries();toast('Dein Passwort ist gespeichert. Willkommen!');
 }catch(error){$('#setupError').textContent=authErrorText(error);$('#setupError').hidden=false;}finally{button.disabled=false;}
};
showMode();
if(supa)supa.auth.onAuthStateChange((event,session)=>{
 if(event==='PASSWORD_RECOVERY')initialSetup='recovery';
 if(authBooting)return;
 if(event==='SIGNED_OUT'){authGeneration++;initialSetup='';user=null;entries=[];editingId=null;needsPasswordSetup=false;authReady=true;render();showMode();return;}
 const eventGeneration=authGeneration;setTimeout(()=>{if(eventGeneration!==authGeneration)return;resolveAuthSession(session).catch(()=>failAuth('Die Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.'));},0);
});
initializeAuth();

const appMenu=$('#appMenu');
if(appMenu){
function closeAppMenu(){appMenu.open=false;}
function openFeature(selector){try{requireAccount();closeAppMenu();$(selector).showModal();saveView();}catch(error){toast(error.message);}}
if($('#openAnnual'))$('#openAnnual').onclick=()=>openFeature('#annualDialog');
if($('#closeAnnual'))$('#closeAnnual').onclick=()=>$('#annualDialog').close();
$('#openFriends').onclick=()=>openFeature('#friendsDialog');
$('#openCalendar').onclick=()=>{openFeature('#calendarDialog');if($('#calendarDialog').open)loadFeed();};
$('#closeFriends').onclick=()=>$('#friendsDialog').close();
$('#closeCalendar').onclick=()=>$('#calendarDialog').close();
for(const id of ['annualDialog','friendsDialog','calendarDialog']){
 const panel=$('#'+id);panel?.addEventListener?.('close',()=>{appMenu.querySelector('summary').focus();saveView();});
}
$('#authButton').addEventListener?.('click',closeAppMenu);
document.addEventListener?.('click',event=>{if(appMenu.open&&!appMenu.contains(event.target))closeAppMenu();});
document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='hidden')saveView();});
window.addEventListener?.('pagehide',saveView);
document.addEventListener?.('keydown',event=>{if(event.key==='Escape'&&appMenu.open){closeAppMenu();appMenu.querySelector('summary').focus();}});
}

