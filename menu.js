(() => {
  const menu = [
    { name: 'Biom', url: '/' },
    { name: 'Particles', url: '/sculpture/' },
    { name: 'Elastic', url: '/elastic/', light: true },
    { name: 'Saikei', url: '/saikei/' },
    { name: 'Context', url: '/context/' },
  ];

  const preview = document.currentScript.dataset.preview;
  const path = preview || location.pathname.replace(/[/](index[.]html)?$/, '') + '/';
  const style = document.createElement('style');
  style.textContent = `
#switch-clock, #clock-options { position:fixed; top:16px; left:18px; color:white; font: 500 15px/1.2 "Helvetica Neue",Helvetica,Arial,sans-serif }
#switch-clock { z-index:5; cursor:pointer; width:44px; height:44px; display:grid; place-content:center; gap:5px; border:0; background:none; filter:drop-shadow(0 1px 3px #0009) }
#switch-clock i { display:block; width:22px; height:1.5px; background:currentColor }
#switch-clock:has(+ :popover-open) i:first-child { transform:translateY(6.5px) rotate(45deg) }
#switch-clock:has(+ :popover-open) i:nth-child(2) { opacity:0 }
#switch-clock:has(+ :popover-open) i:last-child { transform:translateY(-6.5px) rotate(-45deg) }
#clock-options { inset:64px auto auto 24px; margin:0; padding:5px; width:152px; border:0; border-radius:12px; background:#141416e8; backdrop-filter:blur(18px) }
#clock-options a { text-decoration:none; box-sizing:border-box; border:0; width:100%; display:flex; align-items:center; justify-content:space-between; padding:0 14px; height:42px; background:none; color:inherit; border-radius:8px; font:inherit }
#clock-options a:hover { background:#ffffff14 }
#clock-options [aria-current=page]::after { content:""; width:6px; height:6px; border-radius:50%; background:currentColor }
#switch-clock.light { background:#f4f4f0cc; border-radius:50%; color:#101010; filter:none }
#switch-clock:focus-visible, #clock-options a:focus-visible { outline:2px solid #f18a46; outline-offset:2px }
#clock-options { box-sizing:border-box; max-height:calc(100dvh - 80px); overflow:auto }
`;
  document.head.append(style);

  const button = document.createElement('button');
  button.id = 'switch-clock';
  button.type = 'button';
  button.setAttribute('aria-label', 'Выбрать проект');
  button.setAttribute('popovertarget', 'clock-options');
  button.innerHTML = '<i></i><i></i><i></i>';

  const nav = document.createElement('nav');
  nav.id = 'clock-options';
  nav.setAttribute('popover', 'auto');
  nav.setAttribute('aria-label', 'Проекты');
  for (const item of menu) {
    const link = document.createElement('a');
    link.textContent = item.name;
    link.href = preview ? (item.url === preview ? './' : 'https://enotools.ru' + item.url) : item.url;
    if (item.url === path) {
      link.setAttribute('aria-current', 'page');
      if (item.light) button.classList.add('light');
    }
    nav.append(link);
  }
  document.body.append(button, nav);
})();
