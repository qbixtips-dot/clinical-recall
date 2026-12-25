/* Cloud sync for Clinical Recall. Uses only Supabase's publishable browser key.
 * Account cache is isolated by user ID; updates use revision compare-and-swap.
 */
const CLOUD_URL = 'https://mfojrubrkneddbxfwqga.supabase.co';
const CLOUD_PUBLIC_KEY = 'sb_publishable_UVeAwoMTMKiJh8mHex55dw_rSuiVA3y';
const CLOUD_TABLE = 'clinical_recall_progress';
const cloud = {client:null,user:null,rev:0,dirty:false,busy:false,ready:false,conflict:null,timer:null,last:null,message:'Not signed in',gen:0};
const originalSave = save, originalNav = nav;
let guestState = S;
const accountKey = uid => KEY+':account:mfojrubrkneddbxfwqga:'+uid;
const serialize = v => JSON.stringify(v);
const clone = v => JSON.parse(serialize(v));
const hasStudy = v => !!(v&& (Object.keys(v.records||{}).length || Object.keys(v.flags||{}).length || Object.keys(v.notes||{}).length || (v.history||[]).length || Object.values(v.days||{}).some(d=>d.done&&d.done.length)));
function cloudStatus(text){cloud.message=text; const el=$('cloudStatus');if(el)el.textContent=text; const menu=$('cloudButton'); if(menu)menu.textContent=cloud.user?'☁ Cloud account':'☁ Sign in & sync'; const panel=$('cloudPanel'); if(panel&&!panel.hidden)renderCloudPanel();}
function accountCache(){if(!cloud.user)return;try{localStorage.setItem(accountKey(cloud.user.id),serialize({state:S,revision:cloud.rev,dirty:cloud.dirty}));storageOK=true}catch(e){storageOK=false}$('storage').textContent=storageOK?'Progress cached locally':'Local storage unavailable — export backup'}
save = function(){if(!cloud.user){originalSave();guestState=S;return;}let state=serialize(S);if(state!==cloud.last){cloud.last=state;cloud.dirty=true;}accountCache();if(cloud.dirty&&cloud.ready&&!cloud.conflict){cloudStatus('Changes pending');scheduleSync();}};
function scheduleSync(delay=850){clearTimeout(cloud.timer);cloud.timer=setTimeout(()=>syncCloud(),delay);}
function refreshApp(){session=null;originalNav(page==='settings'?'settings':'home');}
function applyCloud(row){S=normalize(row.state);cloud.rev=Number(row.revision);cloud.dirty=false;cloud.last=serialize(S);cloud.conflict=null;accountCache();refreshApp();}
function setConflict(remote){cloud.conflict=remote;cloud.ready=true;accountCache();cloudStatus('Conflict — review both copies');}
function errorText(e){let s=String(e?.message||e||'Unknown error');if(/PGRST205|relation.*does not exist|schema cache|could not find the table/i.test(s))return 'Database setup required. Run the Clinical Recall SQL in Supabase.';if(/fetch|network|offline/i.test(s))return 'Offline or connection failed — changes are saved on this device.';return 'Cloud error: '+s.slice(0,180);}
async function readCloud(uid){const {data,error}=await cloud.client.from(CLOUD_TABLE).select('state,revision,updated_at').eq('user_id',uid).maybeSingle();if(error)throw error;return data;}
async function writeCloud(uid,rev,snapshot){if(rev===0){const {data,error}=await cloud.client.from(CLOUD_TABLE).insert({user_id:uid,state:snapshot,revision:1}).select('revision,updated_at').single();if(error){if(error.code==='23505')return null;throw error;}return data;}const {data,error}=await cloud.client.from(CLOUD_TABLE).update({state:snapshot,revision:rev+1}).eq('user_id',uid).eq('revision',rev).select('revision,updated_at').maybeSingle();if(error)throw error;return data;}
async function syncCloud(force=false){if(!cloud.user||cloud.busy||cloud.conflict)return;let uid=cloud.user.id,g=cloud.gen;cloud.busy=true;cloudStatus('Syncing…');try{
  const remote=await readCloud(uid);
  if(g!==cloud.gen)return;
  cloud.ready=true;
  if(remote&&Number(remote.revision)!==cloud.rev){
    if(cloud.dirty){setConflict(remote);return;}
    if(session&&!force){cloudStatus('Cloud update available — save & exit to sync');return;}
    applyCloud(remote);
  }else if(!remote&&cloud.rev!==0){
    // Unexpected row removal: never recreate it silently with stale data.
    cloudStatus('Cloud record missing — contact support; local copy retained');cloud.ready=false;return;
  }
  if(cloud.dirty || !remote){
    const snapshot=clone(S),snapshotText=serialize(snapshot),expected=cloud.rev;
    let result=await writeCloud(uid,expected,snapshot);
    if(g!==cloud.gen)return;
    if(!result){const newer=await readCloud(uid);if(g!==cloud.gen)return;if(newer){setConflict(newer);return;}throw Error('Progress update was rejected; retry.');}
    cloud.rev=Number(result.revision);cloud.dirty=serialize(S)!==snapshotText;cloud.last=serialize(S);accountCache();
  }
  cloudStatus(cloud.dirty?'Changes pending':'Synced · '+new Date().toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit'}));
}catch(e){if(g===cloud.gen){cloud.ready=false;accountCache();cloudStatus(errorText(e));}}finally{if(g===cloud.gen){cloud.busy=false;if(cloud.dirty&&cloud.ready&&!cloud.conflict)scheduleSync();}}
}
async function activateAccount(user){if(cloud.user?.id===user.id)return;clearTimeout(cloud.timer);cloud.gen++;cloud.busy=false;cloud.user=user;cloud.ready=false;cloud.conflict=null;cloud.rev=0;cloud.dirty=false;
  if(!cloud.user){return;}
  let cached=null;try{cached=JSON.parse(localStorage.getItem(accountKey(user.id))||'null');}catch{}
  if(cached){try{S=normalize(cached.state);cloud.rev=Math.max(0,Number(cached.revision)||0);cloud.dirty=!!cached.dirty}catch{S=blank();}}
  else {S=blank();}
  cloud.last=serialize(S);session=null;cloudStatus('Loading your private progress…');
  // First load before rendering a daily queue, so blank local settings cannot clobber the cloud record.
  const g=cloud.gen;
  try{const row=await readCloud(user.id);if(g!==cloud.gen)return;
    cloud.ready=true;
    if(row){
      if(cached&&cloud.dirty&&cloud.rev!==Number(row.revision)){setConflict(row);}
      else if(!cached||!cloud.dirty){S=normalize(row.state);cloud.rev=Number(row.revision);cloud.last=serialize(S);cloud.dirty=false;}
    }else if(!cached&&hasStudy(guestState)&&confirm('No medical revision progress is stored in this account yet. Copy this browser’s guest progress into your cloud account?')){S=normalize(clone(guestState));cloud.dirty=true;cloud.last=serialize(S);}
    accountCache();refreshApp();if(!cloud.conflict)await syncCloud();
  }catch(e){if(g!==cloud.gen)return;accountCache();refreshApp();cloudStatus(errorText(e));}
}
async function leaveAccount(){if(!cloud.user)return;if(cloud.dirty&&!cloud.conflict)await syncCloud();if((cloud.dirty||cloud.conflict)&&!confirm('Some changes are not synced. Your account’s local copy will remain on this device. Sign out anyway?'))return;try{let {error}=await cloud.client.auth.signOut({scope:'local'});if(error)throw error;deactivateAccount();closeCloudPanel()}catch(e){cloudStatus(errorText(e))}}
function deactivateAccount(){clearTimeout(cloud.timer);cloud.gen++;if(cloud.user)accountCache();cloud.user=null;cloud.rev=0;cloud.dirty=false;cloud.busy=false;cloud.ready=false;cloud.conflict=null;cloud.last=null;S=guestState;session=null;cloudStatus('Not signed in');originalNav('home');}
async function resolveConflict(useCloud){if(!cloud.conflict)return;const remote=cloud.conflict;if(useCloud){if(!confirm('Replace this device’s unsynced progress with the cloud copy? Export a JSON backup first if you want to preserve it.'))return;applyCloud(remote);cloudStatus('Cloud copy loaded');return;}
  if(!confirm('Replace the current cloud copy with this device’s progress? This may discard changes made on another device. Export any important copies first.'))return;
  cloud.rev=Number(remote.revision);cloud.conflict=null;cloud.dirty=true;accountCache();await syncCloud(true);
}
function openCloudPanel(){let panel=$('cloudPanel');panel.hidden=false;renderCloudPanel();}
function closeCloudPanel(){$('cloudPanel').hidden=true;}
function renderCloudPanel(){const body=$('cloudBody');if(!body)return;const status=$('cloudPanelStatus');status.textContent=cloud.message;status.className='cloud-status'+(cloud.conflict?' warning':'');
 if(cloud.user){
  body.innerHTML='<p class="muted">Signed in as <strong>'+E(cloud.user.email||'your Supabase account')+'</strong>. Your question history, due dates, flags, notes and daily progress are saved to your private account.</p>'+
    (cloud.conflict?'<div class="notice"><b>Another device updated progress.</b><p>This device: '+Object.keys(S.records||{}).length+' unique questions. Cloud: '+Object.keys(cloud.conflict.state?.records||{}).length+' unique questions.</p><p>Choose which copy to keep, or export this copy first.</p><div class="actions"><button onclick="resolveConflict(true)">Use cloud copy</button><button onclick="resolveConflict(false)">Keep this device</button></div></div>':'')+
    '<div class="actions"><button class="primary" onclick="syncCloud(true)" '+(cloud.busy||cloud.conflict?'disabled':'')+'>Sync now</button><button onclick="exportData()">Export backup</button><button onclick="leaveAccount()">Sign out</button></div><p class="small muted">To move previous local progress, import a v1 or v2 JSON backup from Data & sources after signing in. Use notes for study only — never enter patient-identifiable information.</p>';
 }else{
  // Preserve values across status updates while the user is typing.
  if($('cloudEmail'))return;
  body.innerHTML='<p class="muted">Create a Clinical Recall account the first time, then use the same email and password on each device. This is a dedicated Supabase project, separate from Mandarin.</p><form id="cloudForm"><label>Email<input type="email" id="cloudEmail" autocomplete="email" required placeholder="you@example.com"></label><label>Password<input type="password" id="cloudPassword" autocomplete="current-password" required minlength="6" placeholder="Password"></label><div class="actions"><button class="primary" type="submit">Sign in</button><button type="button" onclick="authenticate(true)">Create account</button></div></form><p class="small muted">You can also keep studying locally without signing in. An internet connection is required for cloud sync.</p>';
  $('cloudForm').onsubmit=e=>{e.preventDefault();authenticate(false)};
 }
}
async function authenticate(signup){if(!cloud.client){cloudStatus('Supabase client unavailable. Check your internet connection and reload.');return;}let email=$('cloudEmail').value.trim(),password=$('cloudPassword').value;if(!email||password.length<6){cloudStatus('Enter an email and password of at least six characters.');return;}cloudStatus(signup?'Creating account…':'Signing in…');try{let r=signup?await cloud.client.auth.signUp({email,password,options:{emailRedirectTo:new URL('./',location.href).href} }):await cloud.client.auth.signInWithPassword({email,password});if(r.error)throw r.error;if(r.data.user&&r.data.session){await activateAccount(r.data.user);$('cloudBody').innerHTML='';renderCloudPanel()}else cloudStatus('Check your email for confirmation, then return here and sign in.');}catch(e){cloudStatus(errorText(e));}}
async function initCloud(){const topline=document.querySelector('.topline');const container=document.createElement('div');container.className='cloud-top';container.innerHTML='<span id="cloudStatus" aria-live="polite">Not signed in</span><button class="mini" id="cloudButton" onclick="openCloudPanel()">☁ Sign in & sync</button>';topline.appendChild(container);
 const modal=document.createElement('div');modal.id='cloudPanel';modal.className='cloud-overlay';modal.hidden=true;modal.innerHTML='<section class="cloud-dialog" role="dialog" aria-modal="true" aria-labelledby="cloudTitle"><div class="row"><h2 id="cloudTitle">Cloud account</h2><button class="mini" aria-label="Close cloud account" onclick="closeCloudPanel()">Close</button></div><div id="cloudPanelStatus" class="cloud-status" aria-live="polite"></div><div id="cloudBody"></div></section>';document.body.appendChild(modal);
 modal.addEventListener('click',e=>{if(e.target===modal)closeCloudPanel()});document.addEventListener('keydown',e=>{if(e.key==='Escape')closeCloudPanel()});
 if(!window.supabase){cloudStatus('Cloud client unavailable — local mode');return;}
 try{cloud.client=window.supabase.createClient(CLOUD_URL,CLOUD_PUBLIC_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'clinical-recall-supabase-auth-mfojrubrkneddbxfwqga'}});cloud.client.auth.onAuthStateChange((event,sessionData)=>{setTimeout(()=>{if(sessionData?.user)activateAccount(sessionData.user);else if(event==='SIGNED_OUT'&&cloud.user)deactivateAccount();},0)});
 const {data,error}=await cloud.client.auth.getSession();if(error)throw error;if(data.session?.user)await activateAccount(data.session.user);
 }catch(e){cloudStatus(errorText(e));}
 setInterval(()=>{if(!document.hidden&&cloud.user&&!cloud.conflict)syncCloud()},20000);window.addEventListener('online',()=>syncCloud());window.addEventListener('focus',()=>syncCloud());document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncCloud()});
}
initCloud();
