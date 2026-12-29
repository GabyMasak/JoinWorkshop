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
 const matchingPairs = [];

 d.left.rows.forEach((leftRow, leftIndex) => {
  d.right.rows.forEach((rightRow, rightIndex) => {
   if (matches(leftIndex, rightIndex)) {
    matchingPairs.push([leftIndex, rightIndex]);
   }
  });
 });

 return matchingPairs;
}

// ============================================
// GAME STATE
// ============================================

function reset() {
 s = {
  phase: 1,

  // ON clause column selection
  columns: new Set(),
  columnMessage: '',
  columnsCorrect: false,

  // ON clause row pairing
  pending: null,
  paired: new Set(),
  message: '',
  wrong: false,

  // JOIN clause
  choice: 'INNER',

  // SELECT clause
  select: new Set()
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

 const usedLeft = new Set();
 const usedRight = new Set();

 // A row leaves its unmatched group once all
 // its matching pairs have been completed.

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

// ============================================
// SHARED INTERACTIVE TABLES
// ============================================

function groupTable(side, rows) {
 const source = side === 'L' ? d.left : d.right;

 // Step 1: Click column headers.
 // Step 2: Click matching cells.
 // After completion: Tables become read-only.

 const interactive = s.phase === 1 || s.phase === 2;

 const mode = s.phase === 1
     ? 'columns'
     : 'cells';

 return table(
     {
      ...source,
      rows: rows.map(item => item.row)
     },
     side,
     {
      interactive,
      mode,
      selected: s.phase === 1
          ? s.columns
          : new Set()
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

 // Instructions change, but the tables stay
 // in the same position throughout the activity.

 const instructions = s.phase === 1
     ? `
      <h3>Step 1: Identify the ON Columns</h3>

      <p>
        Click the column headers referenced
        in the ON clause above.
      </p>
    `
     : `
      <h3>Step 2: Match the ON Values</h3>

      <p>
        Click matching values in the two columns
        you identified. Watch the corresponding rows
        move into Matched Rows.
      </p>
    `;

 const checkColumns = s.phase === 1
     ? `
      <button
        type="button"
        data-check="columns"
      >
        Check Columns
      </button>

      ${feedback(s.columnMessage, s.columnsCorrect)}
    `
     : '';

 $('#groups').innerHTML = `
    ${instructions}

    <div class="twocol">

      ${groupCard(
     'Unmatched Rows (left)',
     groupTable('L', groups.left),
     'left'
 )}

      ${groupCard(
     'Unmatched Rows (right)',
     groupTable('R', groups.right),
     'right'
 )}

    </div>

    ${checkColumns}

    <div class="matched">
      ${groupCard(
     'Matched Rows',
     matchedOutput,
     'matched'
 )}
    </div>

    ${feedback(s.message, !s.wrong)}
  `;

 // Convert visible row positions to original
 // dataset indices for the cell-matching activity.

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

  // Only the ON-condition columns should glimmer.

  if (Number(column) !== index(side)) {
   element.classList.remove('glimmer');
   element.classList.add('muted');
  }
 });
}

// ============================================
// ACTIVITY 1: READING THE ON CLAUSE
// ============================================

function renderOn() {
 // Highlight the fourth SQL line.
 $('#onSql').innerHTML = sql(query('INNER'), 3);

 // The equijoin question has been removed.
 $('#equiActivity').innerHTML = '';

 // Instructions and interactive tables now
 // live together in the shared groups panel.
 $('#columnActivity').innerHTML = '';
 $('#cellActivity').innerHTML = '';

 $('#groups').hidden = false;

 renderGroups();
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

 return result(
     [
      `a.${d.selectLeft}`,
      `b.${d.selectRight}`
     ],
     outputRows(kind).map(([leftRow, rightRow]) => [
      leftRow?.[leftColumnIndex] ?? null,
      rightRow?.[rightColumnIndex] ?? null
     ])
 );
}

// ============================================
// ACTIVITY 2: READING THE JOIN CLAUSE
// ============================================

function renderJoin() {
 const unlocked = s.phase >= 3;

 $('#joinPanel').classList.toggle('locked', !unlocked);

 if (!unlocked) return;

 // Highlight the third SQL line.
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
// ACTIVITY 3: READING THE SELECT CLAUSE
// ============================================

function renderSelect() {
 const unlocked = s.phase >= 4;

 $('#selectPanel').classList.toggle('locked', !unlocked);

 if (!unlocked) return;

 // Highlight the first SQL line.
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

 // Original reference tables at the top.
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

 // First selection or switching a selection
 // within the same table.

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

  // Preserve the floating row animation.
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

  // ----------------------------------------
  // STEP 1: SELECT ON-COLUMN HEADERS
  // ----------------------------------------

  if (button.dataset.column) {
   if (s.phase !== 1) return;

   const column = button.dataset.column;

   if (s.columns.has(column)) {
    s.columns.delete(column);
   } else {
    s.columns.add(column);
   }

   renderOn();
  }

      // ----------------------------------------
      // CHECK SELECTED COLUMNS
  // ----------------------------------------

  else if (button.dataset.check === 'columns') {
   if (s.phase !== 1) return;

   const correctColumns = new Set([
    `L:${index('L')}`,
    `R:${index('R')}`
   ]);

   const correct =
       s.columns.size === 2 &&
       [...correctColumns].every(column =>
           s.columns.has(column)
       );

   s.columnsCorrect = correct;

   s.columnMessage = correct
       ? 'Correct! Those columns appear in the ON clause.'
       : 'Not quite. Select the two columns named after ON.';

   if (correct) {
    // Switch the same tables to cell-selection mode.
    s.phase = 2;
   }

   renderOn();
  }

      // ----------------------------------------
      // STEP 2: SELECT MATCHING CELLS
  // ----------------------------------------

  else if (button.dataset.cell) {
   handleCell(button.dataset.cell);
  }

      // ----------------------------------------
      // JOIN TYPE SELECTION
  // ----------------------------------------

  else if (button.dataset.join) {
   s.choice = button.dataset.join;

   renderJoin();
   renderSelect();
  }

      // ----------------------------------------
      // ADVANCE TO SELECT CLAUSE
  // ----------------------------------------

  else if (button.dataset.next === 'select') {
   s.phase = 4;

   renderSelect();

   $('#selectPanel').scrollIntoView({
    behavior: 'smooth'
   });
  }

      // ----------------------------------------
      // SELECT CLAUSE COLUMN SELECTION
  // ----------------------------------------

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

 // Keyboard support for interactive headers/cells.
 document.addEventListener('keydown', event => {
  if (
      (event.key === 'Enter' || event.key === ' ') &&
      event.target.matches('[data-column], [data-cell]')
  ) {
   event.preventDefault();
   event.target.click();
  }
 });

 // ------------------------------------------
 // DATASET SWITCHING
 // ------------------------------------------

 $('#dataset').addEventListener('change', event => {
  const selectedIndex = Number(event.target.value);

  if (!datasets[selectedIndex]) return;

  d = datasets[selectedIndex];

  // Reset activities for the new dataset.
  reset();

  // Update the reference library.
  updateReferences(d);
 });
}

// ============================================
// APPLICATION STARTUP
// ============================================

async function start() {
 try {
  // Initialize Rust/WebAssembly.
  await init();

  // Verify datasets are available.
  if (!Array.isArray(datasets) || datasets.length === 0) {
   throw new Error('No datasets were found.');
  }

  // Select Employees & Departments by default.
  d = datasets[0];

  if (!d.left || !d.right) {
   throw new Error(
       'The default dataset is missing its left or right table.'
   );
  }

  // Populate the dataset dropdown.
  const datasetSelect = $('#dataset');

  if (!datasetSelect) {
   throw new Error('Dataset dropdown was not found.');
  }

  datasetSelect.innerHTML = datasets.map((dataset, index) => `
      <option value="${index}">
        ${esc(dataset.name)}
      </option>
    `).join('');

  // Initialize the reference sidebar.
  initReferences(d);

  // Attach event listeners.
  bind();

  // Render the main workspace.
  reset();

 } catch (error) {
  console.error('Join Workshop initialization failed:', error);

  const message = document.createElement('p');

  message.className = 'bad';
  message.textContent =
      `Unable to initialize Join Workshop: ${error.message}`;

  document.querySelector('main').prepend(message);
 }
}

// Start Join Workshop.
start();