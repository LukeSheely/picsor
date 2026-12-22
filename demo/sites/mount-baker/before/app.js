const table = document.querySelector('table');
function addRow(cells, tag = 'td') {
  const row = table.insertRow();
  for (const text of cells) {
    const cell = document.createElement(tag);
    cell.textContent = text;
    row.append(cell);
  }
}
const bytes = Uint8Array.from(atob(TERRAIN.heights), (c) => c.charCodeAt(0));
const heights = new Uint16Array(bytes.buffer);
for (let row = 0; row < TERRAIN.size; row += 20) {
  const cells = [];
  for (let column = 0; column < TERRAIN.size; column += 20) cells.push(heights[row * TERRAIN.size + column]);
  addRow(cells);
}
