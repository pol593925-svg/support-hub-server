// Presentation only: existing nodes, permissions and business handlers are retained.
document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('.tabs');
  const sections = {
    leadsqueue:['Очередь заявок','Фифларен рассматривает запросы сотрудников'], dating:['Сайты знакомств','Справочник площадок команды'],
    hq:['Штаб','Команда и люди, с которыми ты работаешь'],
    shift:['Смена','Рабочее время и взаимные лиды'],
    leave:['Отпроситься','Укажи время и причину отсутствия'],
    notes:['Заметки','Твоё пространство для мыслей и рабочих записей'],
    tasks:['Задачи','Держи важное в фокусе'], feed:['Лента','Новости, публикации и события команды'],
    approve:['Найти апрув','Быстрый поиск нужного подтверждения'], chat:['Чат команды','Обсуждай рабочие вопросы вместе'],
    pm:['Личные сообщения','Разговоры один на один'], swipe:['Дайсерчвинчик','Знакомься с коллегами'],
    leisure:['Досуг','КС, блочный мир и казино'], casino:['Казино','Время сделать перерыв'], tops:['Топ','Достижения и результаты участников'],
    battleship:['Морской бой','Тактика, флот и точный расчёт'], cs16:['Counter-Strike','Командная игра · Dust2 / Inferno'],
    voxel:['Блочный мир · 18+','Один общий мир · постройки и инвентарь сохраняются'], salary:['Зарплата','Расчёты и результаты за месяц'],
    radio:['Радио','Общий эфир и очередь треков'], admin:['Администрирование','Люди, настройки и управление приложением']
  };
  nav.setAttribute('aria-label','Разделы приложения');
  const brand=document.createElement('div');brand.className='hub-brand';
  brand.innerHTML='<span class="hub-mark">L</span><div>Leads Hub<small>РАБОЧЕЕ ПРОСТРАНСТВО</small></div>';
  nav.prepend(brand);
  // Keep the original game buttons and handlers as routing aliases, with one visible entry.
  const gameAliases=document.createElement('div');gameAliases.className='hub-leisure-aliases';gameAliases.hidden=true;
  for(const id of ['cs16','voxel','casino']){const original=nav.querySelector('[data-tab="'+id+'"]');if(original){original.title=sections[id][0];gameAliases.append(original);}}
  nav.append(gameAliases);
  const leisure=document.createElement('button');leisure.type='button';leisure.className='tab-btn';leisure.dataset.leisureMenu='true';leisure.title='Досуг';leisure.setAttribute('aria-label','Досуг');leisure.setAttribute('aria-haspopup','dialog');leisure.setAttribute('aria-controls','hubLeisureDialog');leisure.onclick=()=>window.HubLeisure?.open(leisure);const leisureIcon=document.createElement('span');leisureIcon.className='dock-icon';if(window.HubNavIcon)leisureIcon.append(window.HubNavIcon('leisure'));const leisureLabel=document.createElement('span');leisureLabel.className='dock-label';leisureLabel.textContent='Досуг';leisure.append(leisureIcon,leisureLabel);nav.append(leisure);
  const groups=[['РАБОТА',['hq','shift','leadsqueue','leave','notes','tasks','dating']],['ОБЩЕНИЕ',['feed','chat','pm']],['ДОСУГ',['leisure','swipe','tops','battleship']],['УПРАВЛЕНИЕ',['radio','admin']]];
  for(const [label,ids] of groups){
    const group=document.createElement('div');group.className='hub-navGroup';
    const caption=document.createElement('div');caption.className='hub-navLabel';caption.textContent=label;group.append(caption);
    for(const id of ids){const button=id==='leisure'?leisure:nav.querySelector(`[data-tab="${id}"]`);if(button){button.title=sections[id][0];group.append(button);}}
    nav.append(group);
  }
  const header=document.createElement('header');header.className='hub-header';
  header.innerHTML='<button class="hub-menuToggle" aria-label="Свернуть меню" title="Свернуть меню">☰</button><div class="hub-heading"><div class="hub-eyebrow">LEADS HUB / РАБОЧЕЕ ПРОСТРАНСТВО</div><h1 id="hubPageTitle"></h1><p id="hubPageDescription"></p></div><div class="hub-tools"><span class="hub-date"></span></div>';
  nav.after(header);
  const tools=header.querySelector('.hub-tools');
  for(const id of ['soundToggleBtn','themeToggleBtn','logoutBtn']){const b=document.getElementById(id);if(b){b.classList.add('hub-tool');b.setAttribute('aria-label',b.title);tools.append(b);}}
  header.querySelector('.hub-date').textContent=new Intl.DateTimeFormat('ru',{day:'numeric',month:'long'}).format(new Date());
  header.querySelector('.hub-menuToggle').onclick=()=>{
    const collapsed=document.body.classList.toggle('hub-navCollapsed');
    header.querySelector('.hub-menuToggle').setAttribute('aria-label',collapsed?'Развернуть меню':'Свернуть меню');
    window.dispatchEvent(new Event('resize'));
  };
  function update(){
    const selected=nav.querySelector('[data-tab].active');const id=selected?.dataset.tab||'shift';
    document.getElementById('hubPageTitle').textContent=sections[id]?.[0]||'Leads Hub';
    document.getElementById('hubPageDescription').textContent=sections[id]?.[1]||'';
    document.body.dataset.hubPage=id;
    for(const b of nav.querySelectorAll('[data-tab]')) b.setAttribute('aria-current',b===selected?'page':'false');
    for(const group of nav.querySelectorAll('.hub-navGroup')) group.hidden=![...group.querySelectorAll('[data-tab]')].some(b=>b.style.display!=='none');
  }
  // Also handles role changes and navigation triggered by an existing notification.
  new MutationObserver(update).observe(nav,{subtree:true,attributes:true,attributeFilter:['class','style']});
  update();
});
