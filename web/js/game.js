import init,{compare,is_equijoin} from '../pkg/join_workshop.js';
import {datasets} from './datasets.js';
import {sql,table,result,feedback,esc} from './view.js';
import {
 initReferences,
 updateReferences
} from './reference.js';
const $=s=>document.querySelector(s);
let d,s;
const key=(side)=>side==='L'?d.keyLeft:d.keyRight;
const index=(side)=>side==='L'?d.left.columns.indexOf(d.keyLeft):d.right.columns.indexOf(d.keyRight);
const matches=(li,ri)=>compare(String(d.left.rows[li][index('L')]),String(d.right.rows[ri][index('R')]),'=');
function pairs(){return d.left.rows.flatMap((l,i)=>d.right.rows.flatMap((r,j)=>matches(i,j)?[[i,j]]:[]));}
function reset(){s={phase:0,equi:null,columns:new Set(),pending:null,paired:new Set(),choice:'INNER',select:new Set(),message:'',wrong:false};render();}
function query(kind=s.choice){return [`SELECT a.${d.selectLeft}, b.${d.selectRight}`,`FROM ${d.left.name} a`,`${kind} JOIN ${d.right.name} b`,`ON a.${d.keyLeft} = b.${d.keyRight};`];}
function groupRows(){const matched=pairs().filter(([i,j])=>s.paired.has(`${i}:${j}`));const usedL=new Set(d.left.rows.map((_,i)=>i).filter(i=>pairs().filter(p=>p[0]===i).every(p=>s.paired.has(`${p[0]}:${p[1]}`)) && pairs().some(p=>p[0]===i))),usedR=new Set(d.right.rows.map((_,j)=>j).filter(j=>pairs().filter(p=>p[1]===j).every(p=>s.paired.has(`${p[0]}:${p[1]}`)) && pairs().some(p=>p[1]===j)));return {matched,left:d.left.rows.map((r,i)=>({r,i})).filter(x=>!usedL.has(x.i)),right:d.right.rows.map((r,i)=>({r,i})).filter(x=>!usedR.has(x.i))};}
function groupTable(side,rows,interactive){const original=side==='L'?d.left:d.right;return table({...original,rows:rows.map(x=>x.r)},side,{interactive,mode:'cells',selected:new Set()});}
function renderGroups(){const g=groupRows();const active=s.phase===2;$('#groups').innerHTML=`<h3>Row Pairing</h3><p>Choose matching values from the join-condition columns in the two unmatched groups.</p><div class="twocol">${groupCard('Unmatched Rows (left)',groupTable('L',g.left,active),'left')}${groupCard('Unmatched Rows (right)',groupTable('R',g.right,active),'right')}</div><div class="matched">${groupCard('Matched Rows',g.matched.length?result([...d.left.columns.map(c=>'a.'+c),...d.right.columns.map(c=>'b.'+c)],g.matched.map(([i,j])=>[...d.left.rows[i],...d.right.rows[j]])):'<p>Matched pairs will appear here.</p>','matched')}</div>${feedback(s.message,!s.wrong)}`;
 // Row positions in the unmatched tables are mapped to original indices.
 $('#groups').querySelectorAll('[data-cell]').forEach(el=>{const [side,position,column]=el.dataset.cell.split(':');const record=(side==='L'?g.left:g.right)[Number(position)];el.dataset.cell=`${side}:${record.i}:${column}`;if(Number(column)!==index(side)){el.classList.remove('glimmer');el.classList.add('muted');}});
}
function groupCard(title,body,cls){return `<div class="group ${cls}"><h3>${title}</h3>${body}</div>`;}
function renderOn(){ $('#onSql').innerHTML=sql(query('INNER'),3);
 $('#equiActivity').innerHTML=`<h3>Step 1: Equijoin or non-equijoin?</h3><p>Which kind of condition uses the operator shown in the ON clause?</p>${['Equijoin','Non-equijoin'].map(v=>`<button data-equi="${v}" aria-pressed="${s.equi===v}">${v}</button>`).join('')}${feedback(s.equi? s.equi==='Equijoin'?'Correct! The = operator makes this an equijoin.':'Not quite. Look at the = operator.':'',s.equi==='Equijoin')}`;
 $('#columnActivity').innerHTML=s.phase>=1?`<h3>Step 2: Identify the ON columns</h3><p>Click the two column headers referenced by the ON clause.</p><div class="twocol">${table(d.left,'L',{interactive:true,mode:'columns',selected:s.columns})}${table(d.right,'R',{interactive:true,mode:'columns',selected:s.columns})}</div><button data-check="columns">Check Columns</button>${feedback(s.columnMessage,s.phase>=2)}`:'';
 $('#cellActivity').innerHTML=s.phase>=2?'<h3>Step 3: Match the ON values</h3><p>Select an ON-column cell on each side. Matching rows will move into Matched Rows.</p>':'';
 $('#groups').hidden=s.phase<2;if(s.phase>=2)renderGroups();}
function allMatched(){return pairs().every(([i,j])=>s.paired.has(`${i}:${j}`));}
function outputRows(kind){const ps=pairs(),leftUsed=new Set(ps.map(p=>p[0])),rightUsed=new Set(ps.map(p=>p[1]));const rows=ps.map(([i,j])=>[d.left.rows[i],d.right.rows[j]]);if(kind==='LEFT')d.left.rows.forEach((r,i)=>{if(!leftUsed.has(i))rows.push([r,null]);});if(kind==='RIGHT')d.right.rows.forEach((r,i)=>{if(!rightUsed.has(i))rows.push([null,r]);});return rows;}
function renderJoin(){const unlocked=s.phase>=3;$('#joinPanel').classList.toggle('locked',!unlocked);if(!unlocked)return;$('#joinSql').innerHTML=sql(query(),2);$('#joinChoices').innerHTML=['INNER','LEFT','RIGHT'].map(k=>`<button data-join="${k}" aria-pressed="${s.choice===k}">${k}</button>`).join('');const included={matched:true,left:s.choice==='LEFT',right:s.choice==='RIGHT'};$('#joinGroups').innerHTML=`<div class="groupchecks">${[['matched','Matched Rows'],['left','Unmatched Rows (left)'],['right','Unmatched Rows (right)']].map(([k,v])=>`<div class="checkgroup"><span class="${included[k]?'good':'bad'}">${included[k]?'✓':'✕'}</span> ${v}</div>`).join('')}</div>`;const rows=outputRows(s.choice);$('#joinOutput').innerHTML=`<h3>Output (${rows.length} rows)</h3>${result([`a.${d.selectLeft}`,`b.${d.selectRight}`],rows.map(([l,r])=>[l?.[d.left.columns.indexOf(d.selectLeft)]??null,r?.[d.right.columns.indexOf(d.selectRight)]??null]))}<button data-next="select">Continue to SELECT →</button>`;}
function renderSelect(){const unlocked=s.phase>=4;$('#selectPanel').classList.toggle('locked',!unlocked);if(!unlocked)return;$('#selectSql').innerHTML=sql(query(),0);const options=[...d.left.columns.map((c,i)=>['L',i,c]),...d.right.columns.map((c,i)=>['R',i,c])];$('#selectChoices').innerHTML=`<h3>Click the SELECT columns</h3><div class="columnchips">${options.map(([side,i,c])=>`<button data-select="${side}:${i}" aria-pressed="${s.select.has(side+':'+i)}" class="${s.select.size&&!s.select.has(side+':'+i)?'faded':''}">${side==='L'?'a':'b'}.${esc(c)}</button>`).join('')}</div>`;const desired=new Set([`L:${d.left.columns.indexOf(d.selectLeft)}`,`R:${d.right.columns.indexOf(d.selectRight)}`]);const done=s.select.size===2&&[...desired].every(x=>s.select.has(x));$('#selectOutput').innerHTML=`${feedback(s.select.size?(done?'Correct! Only the requested columns remain.':'Select exactly the columns in the SELECT line.'): '',done)}${done?result([`a.${d.selectLeft}`,`b.${d.selectRight}`],outputRows(s.choice).map(([l,r])=>[l?.[d.left.columns.indexOf(d.selectLeft)]??null,r?.[d.right.columns.indexOf(d.selectRight)]??null])):''}`;}
function render(){ $('#sourceTables').innerHTML=table(d.left,'L')+table(d.right,'R');renderOn();renderJoin();renderSelect();}
function handleCell(code){if(s.phase!==2)return;const [side,ri,ci]=code.split(':');if(Number(ci)!==index(side))return;const val=(side==='L'?d.left:d.right).rows[Number(ri)][Number(ci)];const other=(side==='L'?d.right:d.left).rows.some(row=>compare(String(val),String(row[index(side==='L'?'R':'L')]),'='));if(!other){s.message=`Oops! There are no values equal to ${val} in ${(side==='L'?d.right:d.left).name}.${key(side==='L'?'R':'L')}.`;s.wrong=true;renderGroups();$('#groups').querySelector('.'+(side==='L'?'left':'right')).classList.add('shake');return;}if(!s.pending){s.pending={side,ri:Number(ri)};s.message=`Selected ${val}. Now choose the matching value from the other table.`;s.wrong=false;renderGroups();return;}if(s.pending.side===side){s.pending={side,ri:Number(ri)};s.message='Now select a value from the other table.';renderGroups();return;}const li=side==='L'?Number(ri):s.pending.ri, rj=side==='R'?Number(ri):s.pending.ri;if(matches(li,rj)){s.paired.add(`${li}:${rj}`);s.message='Correct! Matching rows are paired.';s.wrong=false;s.pending=null;renderGroups();const target=$('#groups .matched');target.classList.add('floatin');setTimeout(()=>target.classList.remove('floatin'),2400);if(allMatched()){s.phase=3;renderJoin();}}else{s.pending=null;s.message='These values do not satisfy the ON condition. Try again.';s.wrong=true;renderGroups();}}
function bind(){document.addEventListener('click',e=>{const b=e.target.closest('button,[data-column],[data-cell]');if(!b)return;if(b.dataset.equi){s.equi=b.dataset.equi;if(s.equi==='Equijoin')s.phase=Math.max(s.phase,1);renderOn();}else if(b.dataset.column){if(s.phase!==1)return;const k=b.dataset.column;s.columns.has(k)?s.columns.delete(k):s.columns.add(k);renderOn();}else if(b.dataset.check==='columns'){const correct=new Set([`L:${index('L')}`,`R:${index('R')}`]);const ok=s.columns.size===2&&[...correct].every(x=>s.columns.has(x));s.columnMessage=ok?'Correct! Those columns appear in the ON clause.':'Not quite. Select the two columns named after ON.';if(ok)s.phase=2;renderOn();}else if(b.dataset.cell){handleCell(b.dataset.cell);}else if(b.dataset.join){s.choice=b.dataset.join;renderJoin();renderSelect();}else if(b.dataset.next==='select'){s.phase=4;renderSelect();$('#selectPanel').scrollIntoView({behavior:'smooth'});}else if(b.dataset.select){const k=b.dataset.select;s.select.has(k)?s.select.delete(k):s.select.add(k);renderSelect();}});document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-column],[data-cell]')){e.preventDefault();e.target.click();}});$('#dataset').addEventListener('change', e => {
 d = datasets[Number(e.target.value)];
 // Reset the main activities for the new dataset.
 reset();
 // Update reference SQL and output tables.
 updateReferences(d);
});}

async function start() {
 try {
  // 1. Initialize Rust/WebAssembly.
  await init();

  // 2. Set the default dataset FIRST.
  d = datasets[0];

  // 3. Populate the dataset dropdown.
  const datasetSelect = $('#dataset');

  datasetSelect.innerHTML = datasets.map((dataset, index) => `
      <option value="${index}">
        ${esc(dataset.name)}
      </option>
    `).join('');

  // 4. Explicitly select Employees & Departments.
  datasetSelect.value = '0';

  // 5. Initialize the sidebar using the default dataset.
  initReferences(d);

  // 6. Attach event listeners.
  bind();

  // 7. Display the workspace and activities.
  reset();

 } catch (error) {
  console.error('Join Workshop initialization failed:', error);

  document.querySelector('main').insertAdjacentHTML(
      'afterbegin',
      `
        <p class="bad">
          Unable to initialize Join Workshop:
          ${esc(error.message)}
        </p>
      `
  );
 }
}

start();
