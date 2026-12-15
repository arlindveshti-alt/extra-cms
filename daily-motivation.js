(() => {
  const box = document.getElementById('glassMotivation');
  if (!box) return;

  // Eight rotating themes for real-estate agents. Pair related ideas and actions.
  const themes = [
    [
      ['Besimi fitohet kur mban fjalën, edhe për gjërat e vogla.', 'Një përgjigje e qartë vlen më shumë se një premtim i madh.', 'Klienti mban mend si e trajtove, jo vetëm çfarë i tregove.', 'Besimi rritet kur klienti nuk ka nevojë të të kërkojë dy herë.', 'Kur nuk e di përgjigjen, thuaje. Pastaj gjeje.'],
      ['Sot, konfirmo një detaj që i ke premtuar një klienti.', 'Përgjigju një pyetjeje të mbetur pezull.', 'Mbaj një afat të vogël që ke dhënë.', 'Shkruaj qartë çfarë di dhe çfarë po verifikon.', 'Thuaji klientit kur do të dëgjojë sërish nga ti.']
    ],
    [
      ['Follow up nuk është presion. Është të mos e lësh tjetrin në pritje.', 'Një telefonatë në kohë mund të hapë sërish një bisedë.', 'Një heshtje nuk është domosdoshmërisht një jo.', 'Një mesazh personal vlen më shumë se dhjetë mesazhe njësoj.', 'Bisedat ecin kur të dyja palët e dinë hapin e radhës.'],
      ['Rikthehu te një klient që po pret përgjigje.', 'Përmend një detaj nga biseda e fundit, jo vetëm ofertën.', 'Pyet nëse kërkesa e fundit është ende aktuale.', 'Cakto një datë të qartë për kontaktin e radhës.', 'Mbylle një follow up me një pyetje të thjeshtë.']
    ],
    [
      ['Prona e duhur nis me një pyetje të mirë.', 'Jo çdo klient ka nevojë të shohë më shumë prona. Disa kanë nevojë të dëgjohen më mirë.', 'Një kriter i sqaruar sot kursen një vizitë të panevojshme nesër.', 'Mos e ngatërro buxhetin me atë që klienti nuk pranon të humbasë.', 'Ndonjëherë fjalia më e dobishme është «Çfarë nuk të bindi?»'],
      ['Shëno një gjë që klienti nuk e negocion.', 'Pyet çfarë i pëlqeu te prona që pa së fundi.', 'Sqaroni një kriter përpara se t’i çosh listime të tjera.', 'Përsërit me fjalët e tua kërkesën e klientit dhe lëre ta korrigjojë.', 'Hiq nga lista një pronë që nuk i plotëson kriteret.']
    ],
    [
      ['Tregu nuk shihet i gjithi nga ekrani.', 'Terreni të jep hollësi që nuk i gjen në asnjë listim.', 'Një njohje në lagje mund të vlejë më shumë se një orë kërkim online.', 'Një pronë e re shpesh nis nga një bisedë e vjetër.', 'Vizita nuk është vetëm për klientin. Është edhe mënyra si mëson zonën.'],
      ['Kalo sot nga një zonë ku ke kërkesa aktive.', 'Pyet një njohje lokale çfarë ka ndryshuar në lagje.', 'Verifiko nga afër një detaj të një prone.', 'Kontakto një pronar që nuk e ke pyetur prej kohësh.', 'Shëno një gjë që s’e kishe vënë re në vizitën e fundit.']
    ],
    [
      ['Progres është edhe të kuptosh çfarë nuk funksionoi.', 'Jo çdo ditë sjell një shitje. Çdo ditë mund të sjellë një hap konkret.', 'Mos ia mat vlerën gjithë javës me një telefonatë.', 'Çfarë kontrollon sot është puna jote, jo përgjigjja e klientit.', 'Një bisedë e vështirë nuk e vendos si do të shkojë tjetra.'],
      ['Zgjidh një veprim që mund ta mbarosh para mesditës.', 'Rishiko një refuzim dhe merr prej tij një mësim të dobishëm.', 'Shëno një hap që bëre, edhe nëse ende nuk ka rezultat.', 'Lër mënjanë për pak atë që nuk varet nga ti.', 'Nis ditën me detyrën që ke shtyrë më gjatë.']
    ],
    [
      ['Një shënim i mirë sot të kursen një telefonatë nesër.', 'Agjenda të ndihmon të mbash fjalën edhe kur dita ndryshon.', 'Lista e pastër nuk bëhet duke shtuar më shumë detyra.', 'Në fund të një vizite, shkruaj çfarë vendosët ndërsa e ke ende të freskët.', 'Ritmi fitohet me rutinë, jo duke qenë gjithmonë me nxitim.'],
      ['Shëno në agjendë hapin e ardhshëm për një klient.', 'Lër dhjetë minuta në fund të ditës për të sistemuar kontaktet.', 'Hiq një detyrë që nuk ka më kuptim.', 'Blloko një orar për telefonata para se të mbushet dita.', 'Përditëso statusin e një klienti pas bisedës së fundit.']
    ],
    [
      ['Të thuash «kjo pronë s’është për ty» mund të jetë këshilla më e vlefshme.', 'Një krahasim i ndershëm i jep klientit qartësi për të vendosur.', 'Jo çdo kundërshtim zgjidhet me ulje çmimi.', 'Ajo që klienti do të paguajë dhe ajo që prona vlen nuk janë e njëjta pyetje.', 'Ndonjëherë oferta më e mirë është ajo që je i gatshëm të mos e bësh.'],
      ['Shpjego një kompromis me fakte, jo me superlativa.', 'Krahaso dy alternativa me të njëjtat kritere.', 'Pyet klientin se çfarë e pengon të vendosë.', 'Verifiko një fakt përpara se ta përdorësh në negocim.', 'Trego edhe një kufizim të pronës, jo vetëm anët e mira.']
    ],
    [
      ['Një informacion i ndarë me kolegun mund ta lëvizë kërkesën e duhur.', 'Kur një pronë nuk i përshtatet klientit tënd, mund t’i duhet një kolegu.', 'Puna e ekipit ecën më mirë kur kërkesat janë konkrete.', 'Një pyetje e bërë herët kursen keqkuptime më vonë.', 'Një rast i mbyllur mirë ka vlerë edhe për tjetrin që po mëson.'],
      ['Ndaj me ekipin një kriter të dobishëm nga terreni.', 'Pyet një koleg nëse ka një pronë që i përshtatet një kërkese të hapur.', 'Përshkruaje një kërkesë me zonë, buxhet dhe afat.', 'Ndaj me ekipin një gjë që të funksionoi në bisedën e fundit.', 'Kërko një mendim të dytë për një rast ku ke ngecur.']
    ]
  ];
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Tirane', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  function render() {
    const parts = Object.fromEntries(formatter.formatToParts(new Date()).map(({type,value}) => [type,value]));
    const day = Math.floor(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day))/86400000);
    const [ideas,actions] = themes[day % themes.length];
    const step = Math.floor(day / themes.length);
    const text = ideas[step % ideas.length] + ' ' + actions[(Math.floor(step / ideas.length) + step) % actions.length];
    if (box.textContent !== text) box.textContent = text;
  }
  let timer;
  function resume() {
    clearInterval(timer);
    if (document.visibilityState === 'hidden') return;
    render();
    timer = setInterval(render, 30000);
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('focus',resume);
  resume();
})();
