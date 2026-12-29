import init, { compare } from '../pkg/join_workshop.js';

import { datasets } from './datasets.js';

import {
 sql,
 table,
 result,
 feedback,
 esc
} from './view.js';

import {
 initReferences,
 updateReferences
} from './reference.js';

// ============================================
// DOM HELPERS AND APPLICATION STATE
// ============================================

const $ = selector => document.querySelector(selector);

let d = null;
let s = null;
let initialized = false;

// ============================================
// DATASET HELPERS
// ============================================

function key(side) {
 return side === 'L' ? d.keyLeft : d.keyRight;
}

function index(side) {
 const source = side === 'L' ? d.left : d.right;
 return source.columns.indexOf(key(side));
}

function matches(leftIndex, rightIndex) {
 const leftValue = d.left.rows[leftIndex][index('L')];
 const rightValue = d.right.rows[rightIndex][index('R')];

 return compare(
     String(leftValue),
     String(rightValue),
     '='
 );
}

function pairs() {
 const matchesFound = [];

 d.left.rows.forEach((leftRow, leftIndex) => {
  d.right.rows.forEach((rightRow, rightIndex) => {
   if (matches(leftIndex, rightIndex)) {
    matchesFound.push([leftIndex, rightIndex]);
   }
  });
 });

 return matchesFound;
}

// ============================================
// GAME STATE
// ============================================

function reset() {
 s = {
  phase: 0,
  equi: null,
  columns: new Set(),
  columnMessage: '',
  pending: null,
  paired: new Set(),
  choice: 'INNER',
  select: new Set(),
  message: '',
  wrong: false
 };

 render();
}

// ============================================
// SQL QUERY GENERATION
// ============================================

function query(kind = s.choice) {
 return [
  `SELECT a.${d.selectLeft}, b.${d.selectRight}`,
  `FROM ${d.left.name} a`,
  `${kind} JOIN ${d.right.name} b`,
  `ON a.${d.keyLeft} = b.${d.keyRight};`
 ];
}

// ============================================
// ROW GROUPING
// ============================================

function groupRows() {
 const allPairs = pairs();

 const matched = allPairs.filter(([leftIndex, rightIndex]) =>
     s.paired.has(`${leftIndex}:${rightIndex}`)
 );

 // A row leaves its unmatched group only when
 // all its matching pairs have been completed.
 const usedLeft = new Set();
 const usedRight = new Set();

 d.left.rows.forEach((row, leftIndex) => {
  const relatedPairs = allPairs.filter(
      pair => pair[0] === leftIndex
  );

  if (
      relatedPairs.length > 0 &&
      relatedPairs.every(pair =>
          s.paired.has(`${pair[0]}:${pair[1]}`)
      )
  ) {
   usedLeft.add(leftIndex);
  }
 });

 d.right.rows.forEach((row, rightIndex) => {
  const relatedPairs = allPairs.filter(
      pair => pair[1] === rightIndex
  );

  if (
      relatedPairs.length > 0 &&
      relatedPairs.every(pair =>
          s.paired.has(`${pair[0]}:${pair[1]}`)
      )
  ) {
   usedRight.add(rightIndex);
  }
 });

 return {
  matched,

  left: d.left.rows
      .map((row, index) => ({ row, index }))
      .filter(item => !usedLeft.has(item.index)),

  right: d.right.rows
      .map((row, index) => ({ row, index }))
      .filter(item => !usedRight.has(item.index))
 };
}

function groupTable(side, rows, interactive) {
 const source = side === 'L' ? d.left : d.right;

 return table(
     {
      ...source,
      rows: rows.map(item => item.row)
     },
     side,
     {
      interactive,
      mode: 'cells',
      selected: new Set()
     }
 );
}

function groupCard(title, body, className) {
 return `
    <div class="group ${className}">
      <h3>${title}</h3>
      ${body}
    </div>
  `;
}

// ============================================
// MATCHED / UNMATCHED ROW VISUALIZATION
// ============================================

function renderGroups() {
 const groups = groupRows();
 const interactive = s.phase === 2;

 const matchedOutput = groups.matched.length
     ? result(
         [
          ...d.left.columns.map(column => `a.${column}`),
          ...d.right.columns.map(column => `b.${column}`)
         ],
         groups.matched.map(([leftIndex, rightIndex]) => [
          ...d.left.rows[leftIndex],
          ...d.right.rows[rightIndex]
         ])
     )
     : '<p>Matched pairs will appear here.</p>';

 $('#groups').innerHTML = `
    <h3>Row Pairing</h3>

    <p>
      Choose matching values from the join-condition columns
      in the two unmatched groups.
    </p>

    <div class="twocol">

      ${groupCard(
     'Unmatched Rows (left)',
     groupTable('L', groups.left, interactive),
     'left'
 )}

      ${groupCard(
     'Unmatched Rows (right)',
     groupTable('R', groups.right, interactive),
     'right'
 )}

    </div>

    <div class="matched">
      ${groupCard(
     'Matched Rows',
     matchedOutput,
     'matched'
 )}
    </div>

    ${feedback(s.message, !s.wrong)}
  `;

 // Convert visible row positions back to original dataset indices.
 $('#groups').querySelectorAll('[data-cell]').forEach(element => {
  const [side, position, column] =
      element.dataset.cell.split(':');

  const group = side === 'L'
      ? groups.left
      : groups.right;

  const record = group[Number(position)];

  if (!record) return;

  element.dataset.cell =
      `${side}:${record.index}:${column}`;

  if (Number(column) !== index(side)) {
   element.classList.remove('glimmer');
   element.classList.add('muted');
  }
 });
}

// ============================================
// ACTIVITY 1: ON CLAUSE
// ============================================

function renderOn() {
 $('#onSql').innerHTML = sql(query('INNER'), 3);

 $('#equiActivity').innerHTML = `
    <h3>Step 1: Equijoin or non-equijoin?</h3>

    <p>
      Which kind of condition uses the operator
      shown in the ON clause?
    </p>

    ${['Equijoin', 'Non-equijoin'].map(option => `
      <button
        type="button"
        data-equi="${option}"
        aria-pressed="${s.equi === option}"
      >
        ${option}
      </button>
    `).join('')}

    ${feedback(
     s.equi
         ? s.equi === 'Equijoin'
             ? 'Correct! The = operator makes this an equijoin.'
             : 'Not quite. Look at the = operator.'
         : '',
     s.equi === 'Equijoin'
 )}
  `;

 $('#columnActivity').innerHTML = s.phase >= 1
     ? `
      <h3>Step 2: Identify the ON columns</h3>

      <p>
        Click the two column headers referenced
        by the ON clause.
      </p>

      <div class="twocol">
        ${table(d.left, 'L', {
      interactive: true,
      mode: 'columns',
      selected: s.columns
     })}

        ${table(d.right, 'R', {
      interactive: true,
      mode: 'columns',
      selected: s.columns
     })}
      </div>

      <button type="button" data-check="columns">
        Check Columns
      </button>

      ${feedback(s.columnMessage, s.phase >= 2)}
    `
     : '';

 $('#cellActivity').innerHTML = s.phase >= 2
     ? `
      <h3>Step 3: Match the ON values</h3>

      <p>
        Select an ON-column cell on each side.
        Matching rows will move into Matched Rows.
      </p>
    `
     : '';

 $('#groups').hidden = s.phase < 2;

 if (s.phase >= 2) {
  renderGroups();
 }
}

function allMatched() {
 return pairs().every(([leftIndex, rightIndex]) =>
     s.paired.has(`${leftIndex}:${rightIndex}`)
 );
}

// ============================================
// JOIN OUTPUT GENERATION
// ============================================

function outputRows(kind) {
 const allPairs = pairs();

 const matchedLeft = new Set(
     allPairs.map(pair => pair[0])
 );

 const matchedRight = new Set(
     allPairs.map(pair => pair[1])
 );

 const rows = allPairs.map(([leftIndex, rightIndex]) => [
  d.left.rows[leftIndex],
  d.right.rows[rightIndex]
 ]);

 if (kind === 'LEFT') {
  d.left.rows.forEach((row, index) => {
   if (!matchedLeft.has(index)) {
    rows.push([row, null]);
   }
  });
 }

 if (kind === 'RIGHT') {
  d.right.rows.forEach((row, index) => {
   if (!matchedRight.has(index)) {
    rows.push([null, row]);
   }
  });
 }

 return rows;
}

function selectedOutput(kind) {
 const leftColumnIndex =
     d.left.columns.indexOf(d.selectLeft);

 const rightColumnIndex =
     d.right.columns.indexOf(d.selectRight);

 const rows = outputRows(kind);

 return result(
     [
      `a.${d.selectLeft}`,
      `b.${d.selectRight}`
     ],
     rows.map(([leftRow, rightRow]) => [
      leftRow?.[leftColumnIndex] ?? null,
      rightRow?.[rightColumnIndex] ?? null
     ])
 );
}

// ============================================
// ACTIVITY 2: JOIN CLAUSE
// ============================================

function renderJoin() {
 const unlocked = s.phase >= 3;

 $('#joinPanel').classList.toggle('locked', !unlocked);

 if (!unlocked) return;

 $('#joinSql').innerHTML = sql(query(), 2);

 $('#joinChoices').innerHTML =
     ['INNER', 'LEFT', 'RIGHT'].map(kind => `
      <button
        type="button"
        data-join="${kind}"
        aria-pressed="${s.choice === kind}"
      >
        ${kind}
      </button>
    `).join('');

 const included = {
  matched: true,
  left: s.choice === 'LEFT',
  right: s.choice === 'RIGHT'
 };

 const groups = [
  ['matched', 'Matched Rows'],
  ['left', 'Unmatched Rows (left)'],
  ['right', 'Unmatched Rows (right)']
 ];

 $('#joinGroups').innerHTML = `
    <div class="groupchecks">
      ${groups.map(([key, title]) => `
        <div class="checkgroup">
          <span class="${included[key] ? 'good' : 'bad'}">
            ${included[key] ? '✓' : '✕'}
          </span>
          ${title}
        </div>
      `).join('')}
    </div>
  `;

 $('#joinOutput').innerHTML = `
    <h3>Output (${outputRows(s.choice).length} rows)</h3>

    ${selectedOutput(s.choice)}

    <button type="button" data-next="select">
      Continue to SELECT →
    </button>
  `;
}

// ============================================
// ACTIVITY 3: SELECT CLAUSE
// ============================================

function renderSelect() {
 const unlocked = s.phase >= 4;

 $('#selectPanel').classList.toggle('locked', !unlocked);

 if (!unlocked) return;

 $('#selectSql').innerHTML = sql(query(), 0);

 const options = [
  ...d.left.columns.map((column, index) =>
      ['L', index, column]
  ),

  ...d.right.columns.map((column, index) =>
      ['R', index, column]
  )
 ];

 $('#selectChoices').innerHTML = `
    <h3>Click the SELECT columns</h3>

    <div class="columnchips">
      ${options.map(([side, index, column]) => {
  const id = `${side}:${index}`;
  const selected = s.select.has(id);

  return `
          <button
            type="button"
            data-select="${id}"
            aria-pressed="${selected}"
            class="${s.select.size && !selected ? 'faded' : ''}"
          >
            ${side === 'L' ? 'a' : 'b'}.${esc(column)}
          </button>
        `;
 }).join('')}
    </div>
  `;

 const correctColumns = new Set([
  `L:${d.left.columns.indexOf(d.selectLeft)}`,
  `R:${d.right.columns.indexOf(d.selectRight)}`
 ]);

 const correct =
     s.select.size === 2 &&
     [...correctColumns].every(column =>
         s.select.has(column)
     );

 $('#selectOutput').innerHTML = `
    ${feedback(
     s.select.size
         ? correct
             ? 'Correct! Only the requested columns remain.'
             : 'Select exactly the columns in the SELECT line.'
         : '',
     correct
 )}

    ${correct ? selectedOutput(s.choice) : ''}
  `;
}

// ============================================
// MAIN RENDER
// ============================================

function render() {
 if (!d || !s) return;

 $('#sourceTables').innerHTML =
     table(d.left, 'L') +
     table(d.right, 'R');

 renderOn();
 renderJoin();
 renderSelect();
}

// ============================================
// CELL MATCHING
// ============================================

function handleCell(code) {
 if (s.phase !== 2) return;

 const [side, rowIndex, columnIndex] = code.split(':');

 if (Number(columnIndex) !== index(side)) return;

 const row = Number(rowIndex);

 const source = side === 'L' ? d.left : d.right;
 const other = side === 'L' ? d.right : d.left;

 const otherSide = side === 'L' ? 'R' : 'L';

 const value = source.rows[row][Number(columnIndex)];

 const exists = other.rows.some(otherRow =>
     compare(
         String(value),
         String(otherRow[index(otherSide)]),
         '='
     )
 );

 if (!exists) {
  s.message =
      `Oops! There are no values equal to ${value} ` +
      `in ${other.name}.${key(otherSide)}.`;

  s.wrong = true;

  renderGroups();

  const groupClass = side === 'L' ? '.left' : '.right';

  $('#groups')
      .querySelector(groupClass)
      ?.classList.add('shake');

  return;
 }

 if (!s.pending || s.pending.side === side) {
  s.pending = { side, row };

  s.message =
      `Selected ${value}. Now choose the matching value ` +
      `from the other table.`;

  s.wrong = false;

  renderGroups();
  return;
 }

 const leftIndex = side === 'L'
     ? row
     : s.pending.row;

 const rightIndex = side === 'R'
     ? row
     : s.pending.row;

 if (matches(leftIndex, rightIndex)) {
  s.paired.add(`${leftIndex}:${rightIndex}`);

  s.pending = null;
  s.message = 'Correct! Matching rows are paired.';
  s.wrong = false;

  renderGroups();

  const target = $('#groups .matched');

  target?.classList.add('floatin');

  setTimeout(() => {
   target?.classList.remove('floatin');
  }, 2400);

  if (allMatched()) {
   s.phase = 3;
   renderJoin();
  }
 } else {
  s.pending = null;
  s.message =
      'These values do not satisfy the ON condition. Try again.';

  s.wrong = true;
  renderGroups();
 }
}

// ============================================
// EVENT HANDLING
// ============================================

function bind() {
 document.addEventListener('click', event => {
  const button = event.target.closest(
      'button, [data-column], [data-cell]'
  );

  if (!button || !s) return;

  if (button.dataset.equi) {
   s.equi = button.dataset.equi;

   if (s.equi === 'Equijoin') {
    s.phase = Math.max(s.phase, 1);
   }

   renderOn();
  }

  else if (button.dataset.column) {
   if (s.phase !== 1) return;

   const column = button.dataset.column;

   if (s.columns.has(column)) {
    s.columns.delete(column);
   } else {
    s.columns.add(column);
   }

   renderOn();
  }

  else if (button.dataset.check === 'columns') {
   const correctColumns = new Set([
    `L:${index('L')}`,
    `R:${index('R')}`
   ]);

   const correct =
       s.columns.size === 2 &&
       [...correctColumns].every(column =>
           s.columns.has(column)
       );

   s.columnMessage = correct
       ? 'Correct! Those columns appear in the ON clause.'
       : 'Not quite. Select the two columns named after ON.';

   if (correct) {
    s.phase = 2;
   }

   renderOn();
  }

  else if (button.dataset.cell) {
   handleCell(button.dataset.cell);
  }

  else if (button.dataset.join) {
   s.choice = button.dataset.join;

   renderJoin();
   renderSelect();
  }

  else if (button.dataset.next === 'select') {
   s.phase = 4;

   renderSelect();

   $('#selectPanel').scrollIntoView({
    behavior: 'smooth'
   });
  }

  else if (button.dataset.select) {
   const column = button.dataset.select;

   if (s.select.has(column)) {
    s.select.delete(column);
   } else {
    s.select.add(column);
   }

   renderSelect();
  }
 });

 document.addEventListener('keydown', event => {
  if (
      (event.key === 'Enter' || event.key === ' ') &&
      event.target.matches('[data-column], [data-cell]')
  ) {
   event.preventDefault();
   event.target.click();
  }
 });

 $('#dataset').addEventListener('change', event => {
  const index = Number(event.target.value);

  if (!datasets[index]) return;

  d = datasets[index];

  reset();
  updateReferences(d);
 });
}

// ============================================
// APPLICATION STARTUP
// ============================================

async function start() {
 if (initialized) return;

 try {
  // Initialize Rust/WebAssembly.
  await init();

  // Validate dataset configuration.
  if (!Array.isArray(datasets) || datasets.length === 0) {
   throw new Error('No datasets were found in datasets.js');
  }

  // Establish the default dataset before rendering.
  d = datasets[0];

  if (!d.left || !d.right) {
   throw new Error(
       'The default dataset is missing its left or right table.'
   );
  }

  // Populate the dropdown.
  const datasetSelect = $('#dataset');

  if (!datasetSelect) {
   throw new Error('Dataset dropdown was not found.');
  }

  datasetSelect.innerHTML = datasets.map((dataset, index) => `
      <option value="${index}">
        ${esc(dataset.name)}
      </option>
    `).join('');

  // Initialize the reference library.
  initReferences(d);

  // Attach event listeners.
  bind();

  // Render the default dataset and first activity.
  reset();

  initialized = true;

 } catch (error) {
  console.error('Join Workshop initialization failed:', error);

  const errorMessage = document.createElement('p');

  errorMessage.className = 'bad';
  errorMessage.textContent =
      `Unable to initialize Join Workshop: ${error.message}`;

  document.querySelector('main').prepend(errorMessage);
 }
}

// Start the application.
start();