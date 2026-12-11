const sections = [...document.querySelectorAll('main > section')];
const choices = new Map([...document.querySelectorAll('[data-household]')]
  .map(button => [button.dataset.household, button]));
const viewer = document.querySelector('#viewer');
const emptyMessage = document.querySelector('#empty');

function showSection(id) {
  sections.forEach(section => { section.hidden = section.id !== id; });
  document.querySelector('#' + id + ' h1').focus();
}

for (const choice of choices.values()) {
  choice.addEventListener('click', () => {
    viewer.textContent = choice.querySelector('strong').textContent;
    showSection('opened');
  });
}

for (const toggle of document.querySelectorAll('[data-visibility]')) {
  const choice = choices.get(toggle.dataset.visibility);
  toggle.addEventListener('click', () => {
    const row = choice.closest('li');
    row.hidden = !row.hidden;
    toggle.textContent = row.hidden ? '表示する' : '非表示にする';
    toggle.setAttribute('aria-label', choice.querySelector('strong').textContent + 'を' + toggle.textContent);
    emptyMessage.hidden = [...choices.values()].some(button => !button.closest('li').hidden);
  });
}

document.querySelector('#settings').addEventListener('click', () => showSection('management'));
document.querySelectorAll('[data-back]').forEach(button => {
  button.addEventListener('click', () => showSection('picker'));
});
