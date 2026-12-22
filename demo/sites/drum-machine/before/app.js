const table = document.querySelector('table');
const pattern = ['Kick', 'Snare', 'Hat', 'Clap'].map((name) => {
  const row = table.insertRow();
  row.insertCell().textContent = name;
  return Array.from({ length: 16 }, () => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    row.insertCell().append(box);
    return box;
  });
});

let audio;
let step = 0;
let timer;
document.querySelector('#play').onclick = (event) => {
  audio ??= new AudioContext();
  if (timer) { clearInterval(timer); timer = undefined; event.target.textContent = 'Play'; return; }
  event.target.textContent = 'Stop';
  timer = setInterval(() => {
    pattern.forEach((row, index) => {
      if (!row[step].checked) return;
      const sound = audio.createOscillator();
      sound.frequency.value = 80 + index * 200;
      sound.connect(audio.destination);
      sound.start();
      sound.stop(audio.currentTime + 0.06);
    });
    step = (step + 1) % 16;
  }, 60000 / 110 / 4);
};
