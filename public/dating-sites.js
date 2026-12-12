'use strict';

(() => {
  const sites = [
    ['ВК знакомства'], ['Mamba'], ['Mail.ru Знакомства', 'http://mail.ru/'], ['Любовники.рф', 'http://xn--90acsajcqg6l.xn--p1ai/'], ['Wamba'],
    ['ВКДайвинчик', 'http://ru.lovoo.com/'], ['loveplanet'], ['Flirtplanet'], ['Rambler знакомства'], ['Beboo'], ['loloo'], ['ОкЗнакомства'],
    ['Teamo'], ['Pure'], ['Topface'], ['Табор'], ['Twinby'], ['galaxy'], ['Kiss', 'http://kiss.ru/'], ['Мята'], ['24open'], ['Азбука Веры'],
    ['Без комплексов'], ['вамдам.рф', 'http://xn--80aaej3bc.xn--p1ai/'], ['ВЗнакомстве'], ['Вконтакте'], ['Где папа'], ['за30.рф', 'http://xn--30-6kc1a.xn--p1ai/'],
    ['Знакомства.ру'], ['Ковёр'], ['Ловелас.ру'], ['Навсегда'], ['Однокласники'], ['Президент.ру'], ['ТГДайвинчик'], ['Фотострана'], ['Amorus'], ['anaem'],
    ['Badanga'], ['Badoo'], ['boo'], ['coomeet'], ['Datememe'], ['datemyage.com', 'http://datemyage.com/'], ['deepme.love', 'http://deepme.love/'], ['Dating'],
    ['Facebook (экспресс)'], ['Favoritka'], ['Flirtby'], ['gayfriendly'], ['Hornet'], ['Instagram'], ['LinkedIn'], ['LinkYou'], ['Lov.chat', 'http://lov.chat/'],
    ['Love-navigator.ru', 'http://love-navigator.ru/'], ['Love.ru', 'http://love.ru/'], ['Love&Kiss', 'http://foiz.pro/'], ['loveeto.com', 'http://loveeto.com/'],
    ['Tinder'], ['Rusdate'], ['Meliano'], ['Roomba', 'http://podbor.ru/'], ['podbor.ru', 'http://podbor.ru/'], ['loveStory'], ['WayToHey'], ['Waplog'],
    ['MyLove', 'http://mylove.ru/'], ['soulbot.ru', 'http://soulbot.ru/'], ['Sitelove'], ['lovesta.chat', 'http://lovesta.chat/'], ['Pikabu.ru', 'http://pikabu.ru/'],
    ['poputchiki.ru', 'http://poputchiki.ru/'], ['Yonja.com', 'http://yonja.com/'], ['TikTok'], ['tourbar'], ['randevu.love', 'http://randevu.love/'], ['Reddit'],
    ['zendate.com', 'http://zendate.com/'], ['okcupid'], ['Profi.ru', 'http://profi.ru/'], ['online24'], ['TurkishPersonals'], ['PlanetRomeo'], ['Mamboo'],
    ['skylove'], ['tetatet'], ['Telegram'], ['анонимные чаты'], ['RussianCupid'], ['Дверь в мир'], ['Waydate'], ['LoveHabibi'], ['likoo'], ['Бако'],
    ['бутылка'], ['Threads'], ['Rabota.ru', 'http://rabota.ru/'], ['siberalem'], ['sexplanet'], ['Друг вокруг'], ['zili'], ['thaicupid'], ['Цуефа'],
    ['doski.ru', 'http://doski.ru/'], ['pembepanjur'], ['chitli.love', 'http://chitli.love/'], ['bebs'], ['love.ngs'], ['Потенциальные'], ['Lovecloud'],
    ['Evermatch'], ['Тг чаты'], ['ватсап чаты'], ['Лайкер'], ['Вк сообщества'], ['dododep'], ['Dimdimich'], ['litmatch'], ['Zoe'], ['bibinto'],
    ['SL Sunlight'], ['FlipGo'], ['Dategram'], ['Poznakomil'], ['Сетка'], ['nekto.me', 'http://nekto.me/'], ['душа'], ['ТанТан'], ['Биго'],
    ['Знакомства в Максе'], ['Nektome'], ['Искра'], ['ruswife'], ['чат вдвоем'], ['подбор'], ['SoulMates'], ['BlueSystem'], ['православные знакомства'],
    ['Sweet Meet'], ['Furfur'], ['Доска'], ['Вторичка'], ['МОЖНОЛИЗА'], ['Тг бот'], ['Знакомства Сад'], ['Сообщества'], ['Тг локация'],
    ['Близнецовское Пламя'], ['БлаговестСамара'], ['Scan love'], ['Meeff'], ['Curvy Dating'], ['Дурак онлайн'], ['ruamo'], ['InDating'], ['LoveWoman'],
    ['TopTop'], ['BIGO LIVE']
  ];
  function render() {
    const list = document.getElementById('datingSiteList'), input = document.getElementById('datingSiteSearch');
    if (!list || !input) return;
    const query = input.value.trim().toLocaleLowerCase('ru'); list.replaceChildren();
    const matches = sites.filter(([name]) => name.toLocaleLowerCase('ru').includes(query));
    for (const [name, url] of matches) {
      const item = document.createElement('article'); item.className = 'dating-site-card';
      if (url) {
        const link = document.createElement('a'); link.textContent = name; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        item.append(link);
      } else item.append(document.createTextNode(name));
      list.append(item);
    }
    document.getElementById('datingSiteCount').textContent = 'Найдено: ' + matches.length;
    if (!matches.length) list.append(Object.assign(document.createElement('p'), { textContent: 'Ничего не найдено.' }));
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('datingSiteSearch')?.addEventListener('input', render);
    render();
  });
})();
