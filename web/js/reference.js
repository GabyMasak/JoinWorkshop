import { sql, result, esc } from './view.js';

// ============================================
// REFERENCE LIBRARY STATE
// ============================================

// Preserve selections when datasets change.
const referenceState = {
 dataset: null,
 crossType: 'explicit',
 joinType: 'INNER'
};

// ============================================
// DATASET HELPERS
// ============================================

function getDataset() {
 return referenceState.dataset;
}

function getJoinColumns(dataset) {
 return {
  leftIndex: dataset.left.columns.indexOf(dataset.keyLeft),
  rightIndex: dataset.right.columns.indexOf(dataset.keyRight)
 };
}

function getSelectColumns(dataset) {
 return {
  leftIndex: dataset.left.columns.indexOf(dataset.selectLeft),
  rightIndex: dataset.right.columns.indexOf(dataset.selectRight)
 };
}

function matchingRows(dataset) {
 const { leftIndex, rightIndex } = getJoinColumns(dataset);

 const matches = [];

 dataset.left.rows.forEach((leftRow, leftRowIndex) => {
  dataset.right.rows.forEach((rightRow, rightRowIndex) => {
   if (leftRow[leftIndex] === rightRow[rightIndex]) {
    matches.push({
     leftRow,
     rightRow,
     leftRowIndex,
     rightRowIndex
    });
   }
  });
 });

 return matches;
}

// ============================================
// JOIN OUTPUT GENERATION
// ============================================

function getJoinOutput(dataset, joinType) {
 const matches = matchingRows(dataset);
 const { leftIndex, rightIndex } = getSelectColumns(dataset);

 const rows = matches.map(match => [
  match.leftRow[leftIndex],
  match.rightRow[rightIndex]
 ]);

 const matchedLeft = new Set(
     matches.map(match => match.leftRowIndex)
 );

 const matchedRight = new Set(
     matches.map(match => match.rightRowIndex)
 );

 // Include unmatched left rows.
 if (joinType === 'LEFT' || joinType === 'FULL OUTER') {
  dataset.left.rows.forEach((row, index) => {
   if (!matchedLeft.has(index)) {
    rows.push([row[leftIndex], null]);
   }
  });
 }

 // Include unmatched right rows.
 if (joinType === 'RIGHT' || joinType === 'FULL OUTER') {
  dataset.right.rows.forEach((row, index) => {
   if (!matchedRight.has(index)) {
    rows.push([null, row[rightIndex]]);
   }
  });
 }

 return rows;
}

function getCrossOutput(dataset) {
 const { leftIndex, rightIndex } = getSelectColumns(dataset);

 const rows = [];

 dataset.left.rows.forEach(leftRow => {
  dataset.right.rows.forEach(rightRow => {
   rows.push([
    leftRow[leftIndex],
    rightRow[rightIndex]
   ]);
  });
 });

 return rows;
}

function getNaturalOutput(dataset) {
 const sharedColumns = dataset.left.columns.filter(column =>
     dataset.right.columns.includes(column)
 );

 // NATURAL JOIN requires shared column names.
 if (sharedColumns.length === 0) {
  return [];
 }

 const { leftIndex, rightIndex } = getSelectColumns(dataset);

 const rows = [];

 dataset.left.rows.forEach(leftRow => {
  dataset.right.rows.forEach(rightRow => {
   const allSharedColumnsMatch = sharedColumns.every(column => {
    const leftColumnIndex = dataset.left.columns.indexOf(column);
    const rightColumnIndex = dataset.right.columns.indexOf(column);

    return leftRow[leftColumnIndex] === rightRow[rightColumnIndex];
   });

   if (allSharedColumnsMatch) {
    rows.push([
     leftRow[leftIndex],
     rightRow[rightIndex]
    ]);
   }
  });
 });

 return rows;
}

// ============================================
// SQL SYNTAX GENERATION
// ============================================

function selectLine(dataset) {
 return `SELECT a.${dataset.selectLeft}, b.${dataset.selectRight}`;
}

function naturalSql(dataset) {
 return [
  selectLine(dataset),
  `FROM ${dataset.left.name} a`,
  `NATURAL JOIN ${dataset.right.name} b;`
 ];
}

function crossSql(dataset) {
 if (referenceState.crossType === 'implicit') {
  return [
   selectLine(dataset),
   `FROM ${dataset.left.name} a, ${dataset.right.name} b;`
  ];
 }

 return [
  selectLine(dataset),
  `FROM ${dataset.left.name} a`,
  `CROSS JOIN ${dataset.right.name} b;`
 ];
}

function joinSql(dataset) {
 return [
  selectLine(dataset),
  `FROM ${dataset.left.name} a`,
  `${referenceState.joinType} JOIN ${dataset.right.name} b`,
  `ON a.${dataset.keyLeft} = b.${dataset.keyRight};`
 ];
}

// ============================================
// SHARED OUTPUT PANEL
// ============================================

function outputPanel(dataset, rows) {
 const headers = [
  `a.${dataset.selectLeft}`,
  `b.${dataset.selectRight}`
 ];

 return `
    <div class="reference-output">
      <h4>Output (${rows.length} rows)</h4>
      ${result(headers, rows)}
    </div>
  `;
}

// ============================================
// ALIASES AND DOT NOTATION
// ============================================

function renderAliases(dataset) {
 const leftTable = dataset.left.name;
 const leftColumn = dataset.selectLeft;

 const examples = [
  {
   title: 'No dot notation',
   sqlLines: [
    `SELECT ${leftColumn}`,
    `FROM ${leftTable};`
   ]
  },
  {
   title: 'Dot, no alias',
   sqlLines: [
    `SELECT ${leftTable}.${leftColumn}`,
    `FROM ${leftTable};`
   ]
  },
  {
   title: 'Dot and alias',
   sqlLines: [
    `SELECT a.${leftColumn}`,
    `FROM ${leftTable} a;`
   ]
  }
 ];

 const outputRows = dataset.left.rows.map(row => [
  row[dataset.left.columns.indexOf(leftColumn)]
 ]);

 const examplesHtml = examples.map(example => `
    <div class="reference-example">
      <h4>${esc(example.title)}</h4>

      ${sql(example.sqlLines)}

      ${result([leftColumn], outputRows)}
    </div>
  `).join('');

 return `
    <p>
      An alias is a temporary nickname.
      <span class="orange">${esc(leftTable)}</span>
      can become <span class="orange">a</span>
      using FROM ${esc(leftTable)} AS a
      or FROM ${esc(leftTable)} a.
    </p>

    <h3>Three ways to select the same column</h3>

    <div class="reference-examples">
      ${examplesHtml}
    </div>

    <p>
      All three queries return the same data!
      Dot notation and aliases help reference specific
      columns and tables. They become especially useful
      when JOINs involve columns with the same name.
    </p>

    <h3>With a JOIN</h3>

    ${sql([
  selectLine(dataset),
  `FROM ${dataset.left.name} a`,
  `INNER JOIN ${dataset.right.name} b`,
  `ON a.${dataset.keyLeft} = b.${dataset.keyRight};`
 ])}

    <p>
      Dot notation tells SQL which table supplies each column.
    </p>
  `;
}

// ============================================
// NATURAL JOIN
// ============================================

function renderNatural(dataset) {
 const rows = getNaturalOutput(dataset);

 return `
    <p>
      NATURAL JOIN uses identically named columns
      to pair rows.
    </p>

    ${sql(naturalSql(dataset))}

    ${outputPanel(dataset, rows)}

    <p>
      Matching values in shared columns appear in the result.
    </p>
  `;
}

// ============================================
// CROSS JOIN
// ============================================

function renderCross(dataset) {
 const rows = getCrossOutput(dataset);

 return `
    <p>
      CROSS JOINs form a Cartesian product,
      producing every combination of rows.
    </p>

    <div class="reference-buttons">
      <button
        type="button"
        data-refcross="explicit"
        aria-pressed="${referenceState.crossType === 'explicit'}"
      >
        Explicit
      </button>

      <button
        type="button"
        data-refcross="implicit"
        aria-pressed="${referenceState.crossType === 'implicit'}"
      >
        Implicit
      </button>
    </div>

    ${sql(crossSql(dataset))}

    ${outputPanel(dataset, rows)}

    <p>
      Neither needs an ON condition.
      A WHERE clause may filter results.
      Explicit syntax is preferred.
    </p>
  `;
}

// ============================================
// INNER AND OUTER JOINS
// ============================================

function renderInnerOuter(dataset) {
 const rows = getJoinOutput(
     dataset,
     referenceState.joinType
 );

 const joinTypes = [
  { id: 'INNER', label: 'INNER' },
  { id: 'LEFT', label: 'LEFT' },
  { id: 'RIGHT', label: 'RIGHT' },
  { id: 'FULL OUTER', label: 'FULL OUTER' }
 ];

 const buttons = joinTypes.map(type => `
    <button
      type="button"
      data-refjoin="${type.id}"
      aria-pressed="${referenceState.joinType === type.id}"
    >
      ${type.label}
    </button>
  `).join('');

 const mysqlWarning =
     referenceState.joinType === 'FULL OUTER'
         ? `
        <div class="reference-warning">
          <strong>MySQL compatibility:</strong>
          FULL OUTER JOIN is not directly supported in MySQL.
          This output illustrates its conceptual behavior.
        </div>
      `
         : '';

 return `
    <p>
      INNER JOIN is the default JOIN type.
      LEFT and RIGHT JOINs also include unmatched rows
      from the specified side.
    </p>

    <div class="reference-buttons">
      ${buttons}
    </div>

    ${sql(joinSql(dataset))}

    ${outputPanel(dataset, rows)}

    ${mysqlWarning}
  `;
}

// ============================================
// REFERENCE SECTION RENDERING
// ============================================

const referenceSections = [
 {
  id: 'aliases',
  title: 'Aliases and Dot Notation',
  render: renderAliases
 },
 {
  id: 'natural',
  title: 'NATURAL JOIN',
  render: renderNatural
 },
 {
  id: 'cross',
  title: 'CROSS JOIN',
  render: renderCross
 },
 {
  id: 'innerOuter',
  title: 'INNER and OUTER JOINs',
  render: renderInnerOuter
 }
];

function renderReferences() {
 const container = document.querySelector('#references');
 const dataset = getDataset();

 if (!container || !dataset) return;

 // Remember which sections are expanded.
 const openSections = new Set(
     [...container.querySelectorAll('details[open]')]
         .map(section => section.dataset.reference)
 );

 // Open Aliases by default on first render.
 const firstRender = container.children.length === 0;

 container.innerHTML = referenceSections.map(section => {
  const isOpen = firstRender
      ? section.id === 'aliases'
      : openSections.has(section.id);

  return `
      <details
        data-reference="${section.id}"
        ${isOpen ? 'open' : ''}
      >
        <summary>${esc(section.title)}</summary>

        <div class="refbody">
          ${section.render(dataset)}
        </div>
      </details>
    `;
 }).join('');
}

// ============================================
// PUBLIC FUNCTIONS
// ============================================

export function initReferences(dataset) {
 referenceState.dataset = dataset;

 const container = document.querySelector('#references');

 // Attach one event listener for all reference buttons.
 container.addEventListener('click', event => {
  const crossButton = event.target.closest('[data-refcross]');
  const joinButton = event.target.closest('[data-refjoin]');

  if (crossButton) {
   referenceState.crossType = crossButton.dataset.refcross;
   renderReferences();
  }

  if (joinButton) {
   referenceState.joinType = joinButton.dataset.refjoin;
   renderReferences();
  }
 });

 renderReferences();
}

export function updateReferences(dataset) {
 referenceState.dataset = dataset;
 renderReferences();
}