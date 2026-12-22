const table = document.querySelector('table');
function addRow(cells, tag = 'td') {
  const row = table.insertRow();
  for (const text of cells) {
    const cell = document.createElement(tag);
    cell.textContent = text;
    row.append(cell);
  }
}
addRow(['Star', 'Right ascension', 'Declination', 'Magnitude'], 'th');
for (const [ra, dec, magnitude, , name] of STARS.slice(0, 20)) addRow([name, ra, dec, magnitude]);
