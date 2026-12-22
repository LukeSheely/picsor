const table = document.querySelector('table');
function addRow(cells, tag = 'td') {
  const row = table.insertRow();
  for (const text of cells) {
    const cell = document.createElement(tag);
    cell.textContent = text;
    row.append(cell);
  }
}
addRow(['Year', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], 'th');
for (const row of TEMPERATURE.slice(-20).reverse()) addRow(row.map((value) => value ?? ''));
