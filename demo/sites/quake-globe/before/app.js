const table = document.querySelector('table');
function addRow(cells, tag = 'td') {
  const row = table.insertRow();
  for (const text of cells) {
    const cell = document.createElement(tag);
    cell.textContent = text;
    row.append(cell);
  }
}
addRow(['Place', 'Magnitude', 'Depth (km)', 'Time (UTC)'], 'th');
for (const [, , depth, magnitude, time, place] of QUAKES.slice(-20).reverse()) {
  addRow([place, magnitude, depth, new Date(time).toISOString().slice(0, 16).replace('T', ' ')]);
}
