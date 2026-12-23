const $ = s => document.querySelector(s);
async function load() {
  try {
    const h = await fetch('/api/health').then(r=>r.json());
    $('#health').textContent = h.ok ? '运行正常' : '待检查';
    const data = await fetch('/api/records').then(r=>r.json());
    $('#count').textContent = data.results.length + ' 条';
    $('#records').innerHTML = data.results.length ? data.results.map(r => `
      <article class="record"><span class="tag">${escapeHtml(r.verification_status || '未核验')}</span>
      <h3>${escapeHtml(r.title)}</h3>
      <p>期数：${escapeHtml(r.issue_label)} · 来源：${escapeHtml(r.source_name || '未关联')}</p>
      <p>发布时间：${escapeHtml(r.published_at || '未提供')} · 归档时间：${escapeHtml(r.collected_at)}</p>
      <p><a href="${safeUrl(r.source_url)}" target="_blank" rel="noopener noreferrer">查看原始来源 ↗</a></p></article>`).join('') : '<p class="muted">目前还没有归档记录。管理员完成来源核验后可录入资料。</p>';
  } catch { $('#health').textContent='连接失败'; $('#records').textContent='暂时无法读取数据，请检查部署和数据库配置。'; }
}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function safeUrl(s){try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)?u.href:'#'}catch{return '#'}}
$('#refresh').addEventListener('click',load);
$('#loginBtn').addEventListener('click',()=>$('#authDialog').showModal());
async function auth(path){
 const msg=$('#authMsg'); msg.textContent='处理中…';
 const res=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('#email').value,password:$('#password').value})});
 const d=await res.json();msg.textContent=d.message||d.error||(d.ok?'操作成功':'操作失败');
}
$('#doLogin').addEventListener('click',()=>auth('/api/login'));
$('#doRegister').addEventListener('click',()=>auth('/api/register'));
load();
