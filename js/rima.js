// rima.js — motor de rimas para português do Brasil. Módulo ES puro, sem imports:
// roda igual no navegador e no Node (testes em test/rima.test.mjs).
//
// Ideia geral: a rima é calculada pelo SOM, não pelas letras finais.
//   1. acha os núcleos de sílaba (vogais) e as semivogais (ditongos, hiatos, qu/gu);
//   2. acha a sílaba tônica (acento gráfico; sem acento, regra geral: paroxítona se termina em
//      a/e/o/as/es/os/am/em/ens, oxítona nos demais casos);
//   3. da vogal tônica até o fim, transcreve para uma "chave" fonética simplificada.
//
// Normalizações de pronúncia brasileira aplicadas na chave PERFEITA:
//   · o/e átonos finais viram u/i (bolo→"olu", noite→"oyti"); l em fim de sílaba vira semivogal w
//     (mel=céu, sal=mau, Brasil=viu); "-io/-ia" tônicos: rio=riu, voo=vou;
//   · s/ss/ç/c(e,i)/sc/xc → s; s entre vogais → z; z final → s; ch/sh → x; g(e,i) → j; lh → L; nh → N;
//     rr → R; qu/gu mudos; x = ch por padrão, "ks" em fixo/sexo/táxi…, "s" em próximo/máximo;
//   · vogal tônica + s/z final ganha um i (paz=mais, três=seis, nós=dois, luz=azuis);
//   · ou → o fechado (falou=avô, show, gol); ei → e antes de r/j/x (primeiro, beijo, peixe);
//     ai → a antes de x (caixa=graxa);
//   · vogais nasais são classes próprias (ã ẽ ĩ õ ũ); -em/-ens final = ẽy (também=bem);
//     -am átono = -ão átono (ãw); -ão só rima com -am se a tônica coincidir;
//   · é/ê e ó/ô usam a mesma letra na chave, mas o timbre conhecido (acento gráfico, -el/-ol
//     abertos, ei/eu/oi/ou fechados) fica guardado: timbres opostos rebaixam a rima para nível 1;
//   · consoante muda final ganha um i (rap, hip-hop, internet, rock → "óki" rima com choque).
// Chave TOANTE: só as vogais e semivogais da tônica em diante (consoantes fora), com ei→e, ol→o
//   e -em≈-ãe; por isso o r final dos infinitivos não pesa (falar ~ lá, mulher ~ café).
//
// Palavras digitadas sem acento ("voce", "coracao", "musica"), abreviações de chat ("vc", "mlk",
// "flw") e estrangeirismos do hip-hop ("beat", "flow", "freestyle") são resolvidos por tabelas
// embutidas — nada disso depende do dicionário, então todo cliente calcula o mesmo resultado.

// ------------------------------------------------------------------ tabelas de letras
const BASE = Object.assign(Object.create(null), {
  a: 'a', á: 'a', à: 'a', â: 'a', ã: 'a', e: 'e', é: 'e', ê: 'e', i: 'i', í: 'i',
  o: 'o', ó: 'o', ô: 'o', õ: 'o', u: 'u', ú: 'u', ü: 'u', y: 'i', w: 'u',
});
// 1 agudo · 2 circunflexo · 3 til · 4 grave · 5 trema
const AC = Object.assign(Object.create(null), {
  á: 1, é: 1, í: 1, ó: 1, ú: 1, â: 2, ê: 2, ô: 2, ã: 3, õ: 3, à: 4, ü: 5,
});
const NASAL = { a: 'ã', e: 'ẽ', i: 'ĩ', o: 'õ', u: 'ũ' };
const SEM = { á: 'a', à: 'a', â: 'a', ã: 'a', é: 'e', ê: 'e', í: 'i', ó: 'o', ô: 'o', õ: 'o', ú: 'u', ü: 'u', ç: 'c' };
const RE_DIACRITICO = /[áàâãéêíóôõúüç]/g;
const RE_TEM_DIACRITICO = /[áàâãéêíóôõúüç]/;
const RE_VOGAL = /[aeiouyáàâãéêíóôõúü]/;
const RE_ACENTO = /[áàâãéêíóôõúü]/;
const semAcento = (s) => s.replace(RE_DIACRITICO, (c) => SEM[c]);

// u pronunciado em gue/gui/que/qui (só importa depois da tônica: bilíngue, enxágue)
const RE_U_SOA = /(l[ií]ngu[ei]|aguent|frequ|tranquil|cinquent|sequ[eê]nc|consequ|delinqu|equestr|sangu[ií]n|pingui|sagui|lingui|enx[aá]gue|des[aá]gue|ensanguent|argui|eloqu|unguent)/;
// x com som de "ks" e de "s"
const RE_X_KS = /(fix|[^mv]ex[oa]s?$|^sex|t[aá]xi|t[oó]xic|fluxo|dox[oa]|boxe|l[eé]xic|[oó]xid|oxig|axila|asfixi|flex|complex|conex|anex|convex|perplex|nex[oa]|sax[oô]|maxil)/;
const RE_X_S = /(pr[oó]xim|m[aá]xim|aux[ií]li|troux|sintax)/;

// Pronomes átonos depois de hífen: contam como cauda átona do verbo (amá-la ~ fala).
const CLITICOS = Object.assign(Object.create(null), {
  me: ['mi', 'i'], te: ['ti', 'i'], se: ['si', 'i'], lhe: ['Li', 'i'], lhes: ['Lis', 'i'],
  nos: ['nus', 'u'], vos: ['vus', 'u'], o: ['u', 'u'], a: ['a', 'a'], os: ['us', 'u'], as: ['as', 'a'],
  lo: ['lu', 'u'], la: ['la', 'a'], los: ['lus', 'u'], las: ['las', 'a'], no: ['nu', 'u'], na: ['na', 'a'], nas: ['nas', 'a'],
});

// Estrangeirismos: grafia → "como o brasileiro fala", já com acento indicando a tônica.
const ESTRANGEIRAS = new Map(Object.entries({
  rap: 'répi', raps: 'répis', trap: 'trépi', traps: 'trépis', rapper: 'réper', rappers: 'répers', trapper: 'tréper',
  beat: 'bíti', beats: 'bítis', feat: 'fíti', street: 'istríti', beatbox: 'bitibócs', beatmaker: 'bitimêiquer',
  funk: 'fânqui', funks: 'fânquis', punk: 'pânqui', punks: 'pânquis', mic: 'máiqui', mics: 'máiquis',
  mc: 'emicí', mcs: 'emicís', dj: 'didjêi', djs: 'didjêis', ok: 'oquêi', okay: 'oquêi',
  freestyle: 'fristáio', freestyles: 'fristáios', style: 'istáio', lifestyle: 'laifistáio',
  punchline: 'pantiláini', punchlines: 'pantiláinis', online: 'onláini', offline: 'ofláini', line: 'láini',
  hip: 'rípi', hop: 'rópi', boombap: 'bumbépi', grime: 'gráimi', drill: 'driu', soul: 'sôu', reggae: 'régue',
  jazz: 'jés', blues: 'blus', gol: 'gôu', gols: 'gôus',
  game: 'guêimi', games: 'guêimis', gamer: 'guêimer', gamers: 'guêimers', fake: 'fêiqui', fakes: 'fêiquis',
  make: 'mêiqui', break: 'brêiqui', cake: 'quêiqui', shake: 'xêiqui', milkshake: 'miuquixêiqui',
  like: 'láiqui', likes: 'láiquis', hype: 'ráipi', vibe: 'váibi', vibes: 'váibis', site: 'sáiti', sites: 'sáitis',
  night: 'náiti', light: 'láiti', fight: 'fáiti', right: 'ráiti', nice: 'náici', life: 'láifi', live: 'láivi',
  lives: 'láivis', fire: 'fáier', wifi: 'uaifái', white: 'uáiti', ice: 'áici', bike: 'báiqui', cypher: 'sáifer',
  crew: 'cru', crews: 'crus', new: 'niú', you: 'iú', blue: 'blu', true: 'tru', cool: 'cul', school: 'iscul',
  love: 'lóvi', lover: 'lóver', forever: 'foréver', never: 'néver', over: 'ôver', power: 'páuer', cover: 'cóver',
  boy: 'bói', boys: 'bóis', playboy: 'pleibói', playboys: 'pleibóis', cowboy: 'caubói', motoboy: 'motobói', toy: 'tói',
  play: 'plêi', replay: 'riplêi', display: 'displêi', spray: 'isprêi', sprays: 'isprêis', gay: 'guêi', day: 'dêi',
  player: 'plêier', players: 'plêiers', delivery: 'delíveri', baby: 'bêibi', lady: 'lêidi', money: 'mâni',
  party: 'párti', hobby: 'róbi', sexy: 'sécsi', happy: 'répi', crazy: 'crêizi', story: 'istóri', stories: 'istóris',
  whisky: 'uísqui', king: 'quíngui', queen: 'cuín', ring: 'ríngui', gang: 'guêngui', swag: 'suégui', bling: 'blíngui',
  shopping: 'xópin', marketing: 'márquetin', ranking: 'rânquin', bullying: 'búlin', streaming: 'istrímin',
  feeling: 'fílin', coaching: 'côuxin', legging: 'léguin',
  hater: 'rêiter', haters: 'rêiters', gangster: 'guênguister', gangsta: 'guênguista', brother: 'bróder',
  bro: 'brôu', master: 'máster', mister: 'míster', super: 'súper', hiper: 'híper', hacker: 'ráquer',
  poker: 'pôquer', joker: 'jôquer', killer: 'quíler', loser: 'lúzer', trailer: 'trêiler', uber: 'úber',
  twitter: 'tuíter', youtuber: 'iutúber', youtubers: 'iutúbers', influencer: 'influênser', streamer: 'istrímer',
  designer: 'dizáiner', design: 'dizáin', sniper: 'isnáiper', fighter: 'fáiter', tiktoker: 'tiquitóquer',
  freelancer: 'frilânser', blazer: 'blêizer', laser: 'lêizer',
  black: 'bléqui', back: 'béqui', backup: 'becápi', chat: 'xéti', tablet: 'tabléti', app: 'épi', apps: 'épis',
  whatsapp: 'uatizápi', whats: 'uátis', instagram: 'instagrã', insta: 'ínsta', telegram: 'telegrã',
  facebook: 'feicibúqui', youtube: 'iutúbi', google: 'gúgou', tiktok: 'tiquitóqui', netflix: 'netiflícs',
  iphone: 'aifôni', smartphone: 'ismartifôni', notebook: 'notibúqui', bluetooth: 'blutúfi', email: 'imêiu',
  cash: 'quéxi', flash: 'fléxi', trash: 'tréxi', crush: 'cráxi', rush: 'ráxi', fashion: 'féxon',
  good: 'gúdi', bad: 'bédi', hot: 'róti', shot: 'xóti', shots: 'xótis', dream: 'drím', team: 'tím',
  man: 'mén', men: 'mén', yes: 'iés', yeah: 'ié', yo: 'iô', level: 'lével', levels: 'léveis', label: 'lêibel',
  skate: 'isquêiti', skates: 'isquêitis', surf: 'sârfi', show: 'xôu', shows: 'xôus', flow: 'flôu', flows: 'flôus',
  gold: 'gôudi', boss: 'bós', thug: 'tâgui', look: 'lúqui', single: 'síngou', remix: 'rimícs',
  podcast: 'podiquésti', playlist: 'pleilísti', feedback: 'fidibéqui', startup: 'istartápi', weekend: 'uiquênd',
  kpop: 'queipópi', nerd: 'nérdi', geek: 'guíqui', cosplay: 'cosplêi', download: 'daunlôudi', login: 'loguín',
  software: 'sófitiuér', hardware: 'rárdiuér', mouse: 'máuzi', pizza: 'pítsa', bacon: 'bêicon', drink: 'drínqui',
  drinks: 'drínquis', vip: 'vípi', short: 'xórti', shorts: 'xórtis', jeans: 'jíns', cropped: 'crópedi',
  fitness: 'fítines', crossfit: 'crósfiti', whey: 'uêi', workshop: 'uorquixópi', coach: 'côuxi', job: 'jóbi',
  stress: 'istrés', relax: 'relécs', diamond: 'dáimond', stalker: 'istóquer', spoiler: 'ispóiler', troll: 'trôu',
  selfie: 'séufi', selfies: 'séufis', emoji: 'emôji', hashtag: 'réxitégui', trend: 'trêndi', follow: 'fólou',
  post: 'pôsti', posts: 'pôstis', noob: 'núbi', sticker: 'istíquer', stencil: 'istêncil', bomb: 'bômbi', tag: 'tégui',
}));

// Abreviações de chat → a palavra (final) que elas representam.
const ABREV = new Map(Object.entries({
  vc: 'você', vcs: 'vocês', ce: 'cê', ces: 'cês', tb: 'também', tbm: 'também', tmb: 'também', q: 'que', pq: 'porque',
  oq: 'que', blz: 'beleza', mt: 'muito', mto: 'muito', mta: 'muita', td: 'tudo', tds: 'todos', hj: 'hoje',
  ngm: 'ninguém', cmg: 'comigo', ctg: 'contigo', msm: 'mesmo', vdd: 'verdade', dms: 'demais', n: 'não', nn: 'não',
  naum: 'não', s: 'sim', ss: 'sim', eh: 'é', neh: 'né', ne: 'né', ta: 'tá', tah: 'tá', to: 'tô', toh: 'tô',
  mlk: 'moleque', mlks: 'moleques', mn: 'mano', flw: 'falou', vlw: 'valeu', fml: 'família', sdds: 'saudades',
  sdd: 'saudade', bjs: 'beijos', bj: 'beijo', abs: 'abraços', kd: 'cadê', cade: 'cadê', aki: 'aqui', dnv: 'novo',
  nd: 'nada', qnd: 'quando', qdo: 'quando', tlgd: 'ligado', tmj: 'junto', pdc: 'crer', slk: 'louco', mds: 'deus',
  obg: 'obrigado', pfv: 'favor', pf: 'favor', krl: 'caralho', pqp: 'pariu', gnt: 'gente', glr: 'galera',
  agr: 'agora', qm: 'quem', qq: 'qualquer', dps: 'depois', dp: 'depois', ent: 'então', vdc: 'você', fzr: 'fazer',
  qro: 'quero', qr: 'quer', pprt: 'reto', sla: 'lá', sqn: 'não', mlr: 'melhor',
}));

// Palavras muito comuns que perdem o acento na digitação (gerado por tools/build-wordlist.py →
// tools/acentos.gen.txt). Só entram formas cuja versão sem acento não é palavra ou é raríssima.
const ACENTUADAS = /*@@ACENTOS:INICIO@@*/'também alguém três além história após ninguém você água já segurança cabeça só começou até porém atrás mês espaço português amanhã justiça criança há vitória experiência irmã mudança preço começo será fé céu saída esperança praça memória ciência mãe graça violência dança existência resistência vocês consciência confiança gás família através música ódio ameaça número braço área público raça vários série endereço herói crianças aliança várias fã aparência política última difícil paraíso paciência império próprio saúde último fácil países abraço pedaço começar único aço própria serviço única língua vingança período sério herança inglês fumaça próximo trajetória época essência serviços áreas faço ministério troféu terá lembrança câmara últimos república palhaço chapéu político começa exército rápido conteúdo presença próxima trás pé sábado código graças desgraça inocência diferença líder calçada médico negócio licença município médio negócios caçador aniversário usuários contrário cobrança balança dólares réu cansaço importância músicas século laço histórias necessário histórico indústria famílias lançamento mudanças políticas políticos território matéria relatório ônibus análise comentários cá doença números agência conheço francês parabéns públicos episódio espécie refém pós vídeos traço véu comércio cachaça física poderá silêncio técnico ótimo brasília públicas referência ciúme horário diário príncipe vá decadência lançou médicos mídia usuário funcionários férias lançado máximo próprios secretário terça álbum câncer engraçado gênero próximos começaram escritório estará técnica índia características ciências fãs prédio veículos pés década econômica estádio matemática ótima domínio páginas almoço mantém né comentário municípios cenário conferência esforço infância emergência experiências independência mínimo doçura presidência preços audiência propósito começando décadas próprias águas econômico apreço indivíduos liderança província árvores haverá invés línguas práticas rápida câmera inteligência líderes princípios quilômetros alcançar caráter ceará colégio edifício lançar palhaçada árvore técnicas clássico laboratório método vírus áudio ausência façanha lança salário começam estratégia fórum palácio química tendência científica cérebro elétrica assistência espaços médica paraná residência veículo útil antônio açúcar comitê conheça dançar doenças façam frequência patrimônio símbolo braços católica fará histórica métodos petróleo luís recém chá incêndio lançada agradeço austrália próximas índice diferenças exercício físico lógica bíblia chinês empresário esforços mamãe orçamento pescoço transferência óleo cerimônia consequências documentário espécies esqueça núcleo títulos âmbito difíceis hipótese máxima superfície memórias necessária zé árabe aérea benefícios células específico olimpíadas vigilância avó conteúdos estúdio indígenas tênis álcool calendário consequência equilíbrio moça cadência ridículo suicídio estatísticas freguês inúmeras pacífico técnicos básica circunstâncias relatórios salários séculos índios óculos califórnia construído críticos deverá episódios sentença avanço põe relógio reúne câmeras estávamos evidências fenômeno heróis irmãs móveis proprietário pó raízes tráfego universitário atlético básico construída eletrônico japonês júnior tropeço sofá ética empresários fantástico prêmios pânico síria aconteça britânico democrático goiás indústrias mistério necessárias referências critérios créditos matérias necessários agências dói espetáculo guiné inúmeros mínima potência satélite sobrevivência únicos característica democrática eletrônica funcionário músico ouça repórter vitórias amazônia contemporânea césar grátis misericórdia tráfico árabes avançar eletrônicos móvel músicos romântico científico começamos históricos polêmica tragédia ácido ameaças cabeças excelência grêmio jurídica juízes lembranças moçambique paraíba plástico proprietários remédio saíram econômicas suíça tendências vizinhança estratégias finanças homicídio territórios aéreo edifícios judiciário jurídico juízo remédios tínhamos análises belém básicos indígena seminário voluntários acadêmicos adversário alô crença dará deficiência estatística exigências físicos gráfico lábios péssimo alemã cemitério coincidência comédia forçado ouço transparência alcançou artístico básicas deveríamos econômicos empréstimo mecânica mágico períodos propõe rádios típico agrícola clássicos céus códigos diária escritórios específicos físicas mídias olímpicos piauí províncias prédios ucrânia acadêmico depósito ginásio indonésia inquérito mérito pedaços resíduos sítios artística britânica cópias dólar esperanças ocorrência pá químicos calça crenças diagnóstico específicas inútil laços muçulmanos páscoa anúncios aéreas culinária espanhóis hábitos maracanã síndrome telemóvel temática vôlei clássica escândalo hipóteses jerusalém sacrifício suécia turnê urgência ênfase êxito avanços bagunça demônio dependência formulário obstáculos olímpico únicas adolescência agrícolas dinâmica estátua informática pátio pátria abençoe acadêmica calças ciúmes destruído dicionário doméstica eficiência horários hotéis ignorância péssima soviética elétrico genética gostaríamos lançaram lógico oxigênio saído turístico típica tópico ícone índices almoçar automóveis bêbado capítulos câmaras extraordinário fígado homicídios obrigatório olímpica úteis atlântico destruída diários espíritos exílio forçar gráficos panamá patrocínio pênis secundário semelhança campeã cocaína dançando exercícios gráfica psicológico residências revolucionário substância símbolos traços universitária armário concorrência cúpula fantástica gaúcho poderíamos privilégio propôs substâncias terço táxi túnel britânicos científicos históricas imóveis incluído relevância critério currículo diárias domínios fáceis imóvel literária mísseis módulo praças reforçar santuário adversários asiático automóvel balanço competência conferências intercâmbio observatório pareça proteínas reforço túmulo caçar cenários climáticas doméstico engraçada frágil fábricas insegurança interferência múltiplas pássaros reféns secundária sócios tópicos viúva avançada bélgica bônus dispõe domésticos esqueçam falência farmácia incêndios lançados lançando músculos pareço romântica rápidos temporária voluntário véspera caçadores caíram começado compõem controvérsia energética estética gêmeos gênio literário primária açoite sérios católicos continuará crônica empréstimos helicóptero islâmico lançamentos malásia máscaras painéis tolerância ídolo ótimos abraçar avançado contemporâneo gêneros lideranças mecânico moisés márcio múltiplos obrigatória orgânica permanência prejuízo universitários índio alcançado cardíaco declínio distribuídos endereços líbia miséria primário robô ameaçada concluído desgraçado estádios iguaçu artísticas carácter católico caído célula círculos decorrência distúrbios ginástica injustiça médicas parâmetros sinônimo temporário álbuns anéis anônimo armênia assédio automático blá cardíaca comunitário detém exigência forçada fúria logística plenário proteína raças rosário ruído simpática científicas comunitária custódia dirá eficácia extraordinária geográfica imaginário instância linguística lúcia mônica pássaro ruínas sábio síntese tecnológica tática audiências bactérias berço correspondência demônios desperdício imobiliária imobiliário lápis partículas privilégios químicas químico repertório solitário sólida clã constituído cálculos distribuído diálogos estratégica filósofo grã inédita lourenço polônia previdência robôs simpático tecnológico vovó áustria útero depósitos dramática elétricos evangélica laboratórios paróquia sétimo águia alumínio condomínio croácia gaúcha perímetro precisará raciocínio recomeçar santarém saídas substituído turísticos ótimas abraços centímetros concluída décimo estratégico incluídos lúcio pecuária prejuízos psicológica revolucionária saímos suíte atlântica bancário comissário crônicas diâmetro documentários expõe fenômenos forçando fósseis provisória psicólogo ridícula rápidas telefônica vocabulário vácuo ameaçou auditório avança egoísta estágios governança hambúrguer inédito lâmina lésbica península possuía sólido ídolos abundância atribuído automática cerâmica contribuíram convém destrói helicópteros mereço olimpíada permitirá plásticas seguranças sistemática trágico voluntária alcança arquipélago carência constituída construídas destruídos egípcio fiança jurídicas juíza macedônia maceió missionário pirâmide pênaltis táticas vestígios alianças avançou biológica bêbada cinematográfica construíram ecológico heroína holandês indícios inúteis obstáculo palhaços sábados tecnológicas tecnológicos teríamos épocas ameaçar cafés convivência escócia fêmea irlandês islâmica licenças lésbicas mistérios portátil proíbe prévio pódio rodoviária satanás trará xícara zoológico detrás energético fotográfica músculo patrícia queríamos reúnem sétima sódio vestuário amazônica aquário aéreos cecília consórcio danças egípcios hélio incidência interrogatório intolerância jurídicos milionário moças preguiça solitária soviético subsídios sírio acessórios agrária ajudará apareça arrogância começarem crânio egípcia elétricas fotográfico milímetros minério mínimos noticiário propósitos pérola reforça reforços reservatório tímido acústica ameaçado armazém açores botânico começava compõe constrói fotógrafos irônico mártires revolucionários rígido sacrifícios turística térmica acústico agronegócio atribuída biológico centenário construídos dramático exércitos hídricos incluída miúda psicóloga saírem típicas convergência córrego destruídas espetáculos fóruns garçom genético impõe mercúrio partidária plásticos polêmicas publicitário repórteres sairá terraço transferências controvérsias desconfiança diplomática hipócrita intermediário mediterrâneo muçulmano orgânico periódico plástica rótulo sérvio ameaçando autônomo deficiências diretório discípulos distribuídas ecológica excluídos forçou fértil indiferença insuficiência ministérios monopólio muçulmana mártir poética preguiçoso pênalti semelhanças simbólico sênior sólidos ambulância atraído cadáver esforçar fêmeas inventário metáfora multimídia operário partidários relógios ressonância retórica válidos étnicos artísticos avançados avançando começará contemporâneos engraçados gêmeas militância penitenciária poços problemática providências reconheço rodoviário traçar típicos ângulos clássicas competências domésticas ecrã intermediários intermédio perícia podíamos satélites terços abençoado bancárias cidadã cândido diplomáticas esqueço januário lançam mágicos márcia operários otário psicológicos sabíamos secundários teórica teórico trégua unânime asiáticos cadáveres catástrofe coletânea comunitários dançarina estratégicos estória estúdios geográficas hidrelétrica ideológica jordânia literários moço mármore médios petrópolis polêmico práticos réus simbólica traçado tímida ácidos agropecuária alienígena asiática cálcio disfarçado distribuída eletrônicas evangélico feitiço hemisfério incluídas lençóis magnética milícia orgânicos seminários superfícies supõe sutiã taubaté virgínia vínculos ícones apóstolos cerimônias consultório dependências desnecessário disfarçar engraçadas fantásticos gramática instituído instâncias lançadas lendário lençol letícia mercenários núcleos obediência obtém saberá válvula étnica óbvia advertência anônima boné contemporâneas distúrbio eléctrica espontânea façamos fósforo genocídio hétero missionários monetário náutico proprietária subúrbio várzea aleatória búlgaro climática córdoba dançarino dançarinos eliminatórias hóquei literárias ofereço pontifícia potências protótipo sanduíche teóricos veterinária épico íntimos alcançando atômica autônoma babilônia biológicas caçando contrários dinâmico divergências escândalos espírita islã lâmpadas líquidos notório permaneça sanitário troféus tóxico veterinário óptica ótica acréscimo aperfeiçoamento clínico colônias formulários jacaré moléculas ocorrências sentenças setúbal túneis alcançaram antibióticos circunstância convívio estagiário evangélicos extraordinárias daê inéditas jeová mecânicos partidário preferências provisório publicitária pólvora secretários solidária substituída trágica vésperas balneário bíblico contribuído cérebros extraído húngaro incompetência insistência marítima mínimas míssil pseudônimo subsistência suíço vestiário vês ápice ético êxodo alcançada antecedência assistências avançadas biológicos bíblica conheçam consistência contará enciclopédia filósofos florença potássio quilômetro servirá temáticas traído tóxicos viés vó étnico alemãs alfândega alienígenas artéria bancários bárbaros destruíram dória estaríamos etária expôs gêmea humanitária híbrido incluía magnético matança metrópole módulos ouçam reforçada rígida seguirá subsídio subterrâneo subúrbios turísticas árbitros íamos acadêmicas chácara cruéis descendência desperdiçar excluído orçamentos patético polonês portuária pôster românticos súbita tédio térreo óbito abraça aleatório aquático arqueológico conveniência convênio cresça hidráulica hormônios inexistência maringá originário reforçado traça velório zâmbia abrangência aparências cápsulas discípulo dormitório egoísmo espontâneo impôs inéditos jornalístico medíocre milícias onça põem sanguínea subterrânea sérvios ameaçadas arqueológicos calçadas candomblé crepúsculo cônsul diplomático homofóbico instantânea jundiaí milênio monetária noé'/*@@ACENTOS:FIM@@*/;
const SEM_ACENTO = new Map();
for (const p of ACENTUADAS.split(' ')) if (p) { const s = semAcento(p); if (!SEM_ACENTO.has(s)) SEM_ACENTO.set(s, p); }
// extras que não vêm da lista de frequência (oralidade)
for (const p of 'cê tô tá né só já lá cá pé fé dó pó nó nós vó vô avó avô vovó vovô bebê nenê você café jacaré chulé boné sofá maré picolé rolê dendê axé mané zé josé buquê crochê purê clichê'.split(' ')) {
  const s = semAcento(p);
  if (!SEM_ACENTO.has(s) && !['nos', 'avo', 'bebe', 'no', 'do', 'po'].includes(s)) SEM_ACENTO.set(s, p);
}

function restaurar(w) {
  // w sem acento gráfico: tenta devolver a forma acentuada mais provável
  const m = SEM_ACENTO.get(w.indexOf('ç') >= 0 ? w.replace(/ç/g, 'c') : w);
  if (m) return m;
  const n = w.length;
  if (n >= 3 && w.endsWith('ao')) return w.slice(0, -2) + 'ão';
  if (n >= 4 && w.endsWith('aos') && w !== 'caos') return w.slice(0, -3) + 'ãos';
  if (n >= 4 && w.endsWith('oes')) return w.slice(0, -3) + 'ões';
  if (n >= 4 && w.endsWith('aes')) return w.slice(0, -3) + 'ães';
  if (n >= 5 && w.endsWith('vel')) {
    const v = w[n - 4];
    if (v === 'a') return w.slice(0, -4) + 'ável';
    if (v === 'i') return w.slice(0, -4) + 'ível';
    if (v === 'u') return w.slice(0, -4) + 'úvel';
  }
  if (n >= 6 && w.endsWith('veis')) {
    const v = w[n - 5];
    if (v === 'a') return w.slice(0, -5) + 'áveis';
    if (v === 'i') return w.slice(0, -5) + 'íveis';
  }
  const iss = /issim([oa]s?)$/.exec(w);
  if (iss) return w.slice(0, iss.index) + 'íssim' + iss[1];
  return w;
}

// ------------------------------------------------------------------ limpeza de texto
const RE_BORDA = /^[^a-zà-öø-ÿ]+|[^a-zà-öø-ÿ]+$/g;
const RE_PALAVRA = /^[a-záàâãéêíóôõúüç]+(?:-[a-záàâãéêíóôõúüç]+)*$/;
const RARAS = { è: 'e', ì: 'i', ò: 'o', ù: 'u', ë: 'e', ï: 'i', ö: 'o', ä: 'a', î: 'i', û: 'u', ñ: 'nh', å: 'a', ý: 'i', ÿ: 'i' };

/** Minúsculas, sem pontuação/dígitos nas bordas, mantém acentos. '' se não for palavra. */
export function limpar(palavra) {
  if (typeof palavra !== 'string' || !palavra) return '';
  let s = palavra.normalize('NFC').toLowerCase().replace(/[’‘`´]/g, "'").replace(RE_BORDA, '');
  if (!s) return '';
  const ap = s.lastIndexOf("'");
  if (ap >= 0) s = s.slice(ap + 1);            // d'água → água
  s = s.replace(/[èìòùëïöäîûñåýÿ]/g, (c) => RARAS[c]).replace(/(.)\1{2,}/g, '$1');   // "manooo" → "mano"
  return RE_PALAVRA.test(s) ? s : '';
}

const RE_TOKEN = /[a-zà-öø-ÿ'’-]+/gi;
const RE_RISADA = /^(k{2,}|(ha|he|hi|hu|rs|ks|ah|eh|uh){2,}[hk]?|(hue)+h?|hm+|aff+|pf+|zz+)$/;

/** Última palavra "rimável" de um verso (pula pontuação, emoji, números e risadas). */
export function ultimaPalavra(linha) {
  if (typeof linha !== 'string') return '';
  const tokens = linha.match(RE_TOKEN);
  if (!tokens) return '';
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (RE_RISADA.test(tokens[i].toLowerCase())) continue;
    const t = limpar(tokens[i]);
    if (!t) continue;
    const fim = t.slice(t.lastIndexOf('-') + 1);
    if (!RE_VOGAL.test(fim) && !ABREV.has(fim)) continue;      // "hmm", "pff", "k"
    return t;
  }
  return '';
}

// ------------------------------------------------------------------ análise fonética
// Devolve { tp, ton, P, T, timbre, ult, acento } para uma palavra SEM hífen (ou null).
// tp[i]: 'V' núcleo de sílaba · 'G' semivogal · 'S' u mudo de qu/gu · 'C' consoante.
function analisar(w) {
  const n = w.length;
  if (n === 0) return null;
  const tp = new Array(n);
  let ult = -1, pen = -1, acento = -1, til = -1, uSoa;
  for (let i = 0; i < n; i++) {
    const c = w[i], b = BASE[c];
    if (b === undefined) { tp[i] = 'C'; continue; }
    const ac = AC[c] | 0;
    const ant = i > 0 ? w[i - 1] : '';
    const prox = i + 1 < n ? w[i + 1] : '';
    const proxB = prox ? BASE[prox] : undefined;
    let t = 'V';
    if (b === 'u' && c !== 'w' && (ac === 0 || ac === 5) && (ant === 'q' || ant === 'g') && proxB !== undefined) {
      // qu/gu + vogal: o u é mudo antes de e/i (quero, guerra) e semivogal antes de a/o (água, quando)
      if (ac === 5 || (proxB !== 'e' && proxB !== 'i')) t = 'G';
      else { if (uSoa === undefined) uSoa = RE_U_SOA.test(w); t = uSoa ? 'G' : 'S'; }
    } else if (ac === 3) {
      t = 'V';
    } else if ((c === 'o' && ant === 'ã') || (c === 'e' && (ant === 'ã' || ant === 'õ'))) {
      t = 'G';                                   // ão, ãe, õe
    } else if ((b === 'i' || b === 'u') && ac === 0) {
      const antV = i > 0 && tp[i - 1] === 'V';
      if ((c === 'w' || c === 'y') && !antV && proxB !== undefined) t = 'C';   // web, yoga
      else if (antV) {
        // i/u depois de vogal: semivogal (pai, meu), salvo hiatos clássicos
        let hiato = false;
        if (prox === 'n' && w[i + 2] === 'h') hiato = true;                    // ra-i-nha, mo-i-nho
        else if (prox === 'l' || prox === 'm' || prox === 'n' || prox === 'r' || prox === 'z') {
          const d = w[i + 2];                                                  // ru-im, ju-iz, sa-ir, a-in-da
          if (d === undefined) hiato = true;
          else if (BASE[d] === undefined && d !== 'h' && d !== prox) hiato = true;
        } else if (b === 'i' && prox === 'u' && (i + 2 === n || (i + 3 === n && w[i + 2] === 's'))) hiato = true; // sa-iu
        if (!hiato && BASE[ant] === b && !AC[ant]) hiato = true;               // xi-i-ta
        t = hiato ? 'V' : 'G';
      }
    }
    tp[i] = t;
    if (t === 'V') {
      pen = ult; ult = i;
      if (ac === 1 || ac === 2) acento = i; else if (ac === 3) til = i;
    }
  }
  if (ult < 0) return null;

  // ---- tônica
  let ton;
  if (acento >= 0) ton = acento;
  else if (til >= 0 && til === ult) ton = til;
  else {
    const f = n > 1 && w[n - 1] === 's' ? n - 1 : n;
    const L = w[f - 1], L2 = f >= 2 ? w[f - 2] + L : L;
    const parox = L === 'a' || L === 'e' || L === 'o' || L2 === 'am' || L2 === 'em' ||
      (L2 === 'en' && f < n) || (L === 'y' && tp[f - 1] === 'V');
    ton = parox && pen >= 0 ? pen : ult;
  }

  // ---- chave fonética da tônica em diante
  let P = '', T = '', timbre = '';
  let antVogal = false;
  let xk = -1;
  let i = ton;
  while (i < n) {
    const c = w[i], t = tp[i];
    if (t === 'V') {
      const b = BASE[c], ac = AC[c] | 0, tonica = i === ton;
      let j = i + 1;
      let nasal = ac === 3, semi = '', semiMuda = false, codaN = false;
      if (j < n && tp[j] === 'G') {
        const gb = BASE[w[j]];
        semi = gb === 'u' || gb === 'o' ? 'w' : 'y';
        j++;
      }
      if (!nasal && j < n && (w[j] === 'm' || w[j] === 'n')) {
        const d = w[j + 1];
        if (d === undefined) codaN = true;
        else if (BASE[d] === undefined && !(w[j] === 'n' && d === 'h')) codaN = true;
        if (codaN) { nasal = true; j++; }
      }
      const fim = j >= n || (j === n - 1 && w[j] === 's');
      let v = nasal ? NASAL[b] : b;
      if (nasal && codaN && fim && !semi) {
        if (b === 'e') semi = 'y';                      // -em, -ens, -en → ẽy
        else if (b === 'a' && !tonica) semi = 'w';      // -am átono → ãw (= -ão átono)
      }
      let tv = v;
      if (nasal && semi === 'y' && (b === 'e' || b === 'a')) tv = 'ã';     // toante: bem ≈ mãe
      const proxNuc = !semi && !codaN && j < n && tp[j] === 'V';
      if (!tonica && !nasal && !semi && (fim || proxNuc)) {
        if (v === 'o') v = tv = 'u'; else if (v === 'e') v = tv = 'i';     // átonas finais / em hiato
      }
      if (tonica && !nasal && (b === 'e' || b === 'o')) {
        if (ac === 1) timbre = 'a';
        else if (ac === 2) timbre = 'f';
        else if (b === 'o' && semi === 'w') timbre = 'f';                  // ou
        else if (semi && i === ult) timbre = 'f';                          // sei, meu, foi (abertos levam acento)
        else if (w[j] === 'l' && (j === n - 1 || (j === n - 2 && w[n - 1] === 's'))) timbre = 'a';  // papel, sol
      }
      if (!tonica && proxNuc && !nasal && j === ult && !AC[w[ult]] && (v === 'i' || v === 'u') &&
          (ult === n - 1 || (ult === n - 2 && w[n - 1] === 's'))) {
        // ditongo crescente final: his-tó-ria, á-rea, má-goa (= água), sé-rie, con-tí-nuo
        const fv = w[ult] === 'o' ? 'u' : w[ult] === 'e' ? 'i' : BASE[w[ult]];
        if (fv !== v) { const g = v === 'i' ? 'y' : 'w'; P += g; T += g; }
        antVogal = true;
        i = j;
        continue;
      }
      if (!(antVogal && !tonica && P[P.length - 1] === v)) { P += v; T += tv; }
      // tônica + e/o átono final colado: rio=riu, voo=vou, caos=maus, continue~fui, doe~foi
      if (tonica && !nasal && !semi && j === ult && tp[j] === 'V' && (j === n - 1 || (j === n - 2 && w[n - 1] === 's'))) {
        const fb = w[j];
        if (fb === 'o') {
          if (b === 'i' || b === 'a') { semi = 'w'; j++; }
          else if (b === 'o') { timbre = 'f'; semiMuda = true; j++; }
          else if (b === 'u') { semiMuda = true; j++; }
        } else if (fb === 'e' && (b === 'u' || b === 'o' || b === 'a')) { semi = 'y'; j++; }
      }
      const teveSemi = semi !== '' || semiMuda;
      if (semi) {
        const d = w[j], d2 = w[j + 1];
        if (!nasal && b === 'o' && semi === 'w') {
          // ou → o
        } else if (!nasal && b === 'e' && semi === 'y') {
          const some = (d === 'r' && d2 !== undefined && d2 !== 'r' && BASE[d2] !== undefined) || d === 'j' || d === 'x' ||
            (d === 'c' && d2 === 'h') || (d === 'g' && (BASE[d2] === 'e' || BASE[d2] === 'i'));
          if (!some) P += 'y';                           // toante: ei → e sempre
        } else if (!nasal && b === 'a' && semi === 'y' && (d === 'x' || (d === 'c' && d2 === 'h'))) {
          // caixa → "axa"
        } else { P += semi; T += semi; }
      }
      if (tonica && !nasal && !teveSemi && b !== 'i' && j === n - 1 && (w[j] === 's' || w[j] === 'z')) {
        P += 'y'; if (b !== 'e') T += 'y';               // paz=mais, três=seis, nós=dois, luz=azuis
      }
      antVogal = true;
      i = j;
      continue;
    }
    if (t === 'S') { i++; continue; }
    if (t === 'G') { P += BASE[c] === 'u' || c === 'o' ? 'w' : 'y'; antVogal = true; i++; continue; }

    // ---- consoantes
    const prox = w[i + 1], ant = w[i - 1];
    const proxB = prox === undefined ? undefined : BASE[prox];
    let f = '', pula = 1;
    switch (c) {
      case 'h': break;
      case 'c':
        if (prox === 'h') { f = 'x'; pula = 2; }
        else if (proxB === 'e' || proxB === 'i') f = 's';
        else f = 'k';
        break;
      case 'ç': f = 's'; break;
      case 's':
        if (prox === 's' || prox === 'ç') { f = 's'; pula = 2; }
        else if (prox === 'h') { f = 'x'; pula = 2; }
        else if (prox === 'c' && (BASE[w[i + 2]] === 'e' || BASE[w[i + 2]] === 'i')) { f = 's'; pula = 2; }
        else if (ant !== undefined && BASE[ant] !== undefined && proxB !== undefined) f = 'z';
        else f = 's';
        break;
      case 'z':
        if (prox === 'z') f = '';
        else f = proxB === undefined ? 's' : 'z';
        break;
      case 'x':
        if (prox === undefined) f = 'ks';
        else if (prox === 'c' && (BASE[w[i + 2]] === 'e' || BASE[w[i + 2]] === 'i')) { f = 's'; pula = 2; }
        else if (proxB === undefined) f = 's';
        else {
          if (xk < 0) xk = RE_X_S.test(w) ? 2 : RE_X_KS.test(w) ? 1 : 0;
          if (xk === 1) f = 'ks'; else if (xk === 2) f = 's';
          else if (i === 1 && BASE[w[0]] === 'e') f = 'z';
          else f = 'x';
        }
        break;
      case 'g':
        if (tp[i + 1] === 'S') { f = 'g'; pula = 2; }
        else if (tp[i + 1] === 'G' && proxB === 'u') { f = 'gw'; pula = 2; }
        else if (proxB === 'e' || proxB === 'i') f = 'j';
        else f = prox === 'g' ? '' : 'g';
        break;
      case 'q':
        if (tp[i + 1] === 'S') { f = 'k'; pula = 2; }
        else if (tp[i + 1] === 'G') { f = 'kw'; pula = 2; }
        else f = 'k';
        break;
      case 'l':
        if (prox === 'h') { f = 'L'; pula = 2; }
        else if (prox === 'l') f = '';
        else if (proxB === undefined && antVogal) {
          // l em fim de sílaba = semivogal w (mel=céu, sal=mau, Brasil=viu, azul~tatu)
          const u = P[P.length - 1];
          if (u !== 'u' && u !== 'ũ' && u !== 'w') P += 'w';
          const tu = T[T.length - 1];
          if (tu !== 'o' && tu !== 'u' && tu !== 'ũ' && tu !== 'w') T += 'w';
          i++;
          continue;
        } else f = 'l';
        break;
      case 'n':
        if (prox === 'h') { f = 'N'; pula = 2; }
        else f = prox === 'n' ? '' : 'n';
        break;
      case 'r':
        if (prox === 'r') { f = 'R'; pula = 2; }
        else if ((ant === 'n' || ant === 'l' || ant === 's') && proxB !== undefined) f = 'R';
        else f = 'r';
        break;
      case 'p':
        if (prox === 'h') { f = 'f'; pula = 2; }
        else f = prox === 'p' ? '' : 'p';
        break;
      case 't':
        if (prox === 'h') { f = 't'; pula = 2; }
        else f = prox === 't' ? '' : 't';
        break;
      case 'w': f = 'v'; break;
      case 'y': f = 'y'; break;
      default: f = prox === c ? '' : c;           // b d f j k m v …
    }
    if (f) {
      if (antVogal || !P.endsWith(f)) P += f;
      antVogal = false;
    }
    i += pula;
  }
  // consoante "muda" no fim ganha um i: rap, hip-hop, internet, rock, blog
  const u = w[n - 1];
  if (u === 'b' || u === 'c' || u === 'd' || u === 'f' || u === 'g' || u === 'k' || u === 'p' || u === 'q' || u === 't' || u === 'v' || u === 'j') {
    P += 'i'; T += 'i';
  }
  return { tp, ton, P, T, timbre, ult, acento };
}

// forma → { forma, P, T, timbre } ; confiavel = grafia de dicionário (não tenta "consertar" acentos)
function calcular(w, confiavel) {
  let forma = w, clit = '';
  if (w.indexOf('-') >= 0) {
    const ps = w.split('-');
    const ultimo = ps[ps.length - 1];
    if (CLITICOS[ultimo] && ps.length >= 2) { clit = ultimo; forma = ps[ps.length - 2]; }
    else forma = ultimo;
  }
  if (!confiavel) {
    const ab = ABREV.get(forma);
    if (ab) forma = ab;
  }
  let fon = ESTRANGEIRAS.get(forma);
  if (!fon) {
    if (!confiavel && !RE_ACENTO.test(forma)) forma = restaurar(forma);
    fon = forma;
  }
  const a = analisar(fon);
  if (!a) return null;
  if (clit) {
    const cl = CLITICOS[clit];
    return { forma: forma + '-' + clit, P: a.P + cl[0], T: a.T + cl[1], timbre: a.timbre };
  }
  return { forma, P: a.P, T: a.T, timbre: a.timbre };
}

const CACHE = new Map();
function info(palavra) {
  const w = limpar(palavra);
  if (!w) return null;
  let r = CACHE.get(w);
  if (r !== undefined) return r;
  r = calcular(w, false);
  if (CACHE.size > 20000) CACHE.clear();
  CACHE.set(w, r);
  return r;
}

/** Chaves de rima: { perfeita, toante } (mais `timbre`: 'a' aberto, 'f' fechado, '' indefinido) ou null. */
export function chaveRima(palavra) {
  const r = info(palavra);
  return r ? { perfeita: r.P, toante: r.T, timbre: r.timbre } : null;
}

/** 0 = não rima · 1 = toante/imperfeita · 2 = perfeita. Mesma palavra → 0. */
export function nivelRima(a, b) {
  const x = info(a), y = info(b);
  if (!x || !y || x.forma === y.forma) return 0;
  if (x.P === y.P) return x.timbre && y.timbre && x.timbre !== y.timbre ? 1 : 2;
  // Na fala (e no rap) o R do fim some: "fuder" soa "fudê" e rima cheio com "você"; "ganhar" com "lá".
  const semR = (p) => (/^[aeiou]r$/.test(p) ? p[0] : p);
  if (semR(x.P) === semR(y.P)) return x.timbre && y.timbre && x.timbre !== y.timbre ? 1 : 2;
  return x.T === y.T ? 1 : 0;
}

// ------------------------------------------------------------------ sílabas
const MUDAS = 'bcdfgkptv';
function silabasDe(w) {
  const a = analisar(w);
  if (!a) return { sil: [w], ton: 0 };
  const { tp, ton } = a, n = w.length;
  const nuc = [];
  for (let i = 0; i < n; i++) if (tp[i] === 'V') nuc.push(i);
  const cortes = [0];
  for (let k = 1; k < nuc.length; k++) {
    let ini = nuc[k - 1] + 1;                       // primeiro índice depois do núcleo anterior
    while (ini < nuc[k] && tp[ini] === 'G' && w[ini - 1] !== 'q' && w[ini - 1] !== 'g') ini++;
    const fim = nuc[k];
    let s = ini;
    if (fim > ini) {
      let u1;                                        // início da última unidade consonantal
      if (tp[fim - 1] === 'S' || tp[fim - 1] === 'G') u1 = fim - 2;        // qu, gu
      else if (fim - 2 >= ini && w[fim - 1] === 'h' && 'clnpts'.includes(w[fim - 2])) u1 = fim - 2;  // ch lh nh
      else u1 = fim - 1;
      if (u1 < ini) u1 = ini;
      s = u1;
      const c1 = w[fim - 1];
      if (u1 === fim - 1 && (c1 === 'l' || c1 === 'r') && u1 - 1 >= ini && MUDAS.includes(w[u1 - 1])) s = u1 - 1;  // br, cl, tr…
    }
    cortes.push(s);
  }
  // paroxítonas terminadas em ditongo crescente: his-tó-ria, sé-rie, á-rea, con-tí-nuo
  const m = nuc.length;
  if (a.acento >= 0 && m >= 3 && nuc[m - 2] > ton && nuc[m - 1] === nuc[m - 2] + 1 && !AC[w[nuc[m - 2]]] && !AC[w[nuc[m - 1]]] &&
      'iueo'.includes(w[nuc[m - 2]]) && (nuc[m - 1] === n - 1 || (nuc[m - 1] === n - 2 && w[n - 1] === 's'))) {
    cortes.pop();
  }
  const sil = [];
  let iTon = 0;
  for (let k = 0; k < cortes.length; k++) {
    const de = cortes[k], ate = k + 1 < cortes.length ? cortes[k + 1] : n;
    if (ton >= de && ton < ate) iTon = k;
    sil.push(w.slice(de, ate));
  }
  return { sil, ton: iTon };
}

/** Divisão silábica aproximada: silabas('batalha') → ['ba','ta','lha']. */
export function silabas(palavra) {
  const w = limpar(palavra);
  if (!w) return [];
  const out = [];
  for (const parte of w.split('-')) for (const s of silabasDe(parte).sil) out.push(s);
  return out;
}

/** Índice (em silabas()) da sílaba tônica, ou -1. */
export function silabaTonica(palavra) {
  const w = limpar(palavra);
  if (!w) return -1;
  const partes = w.split('-');
  let base = 0, alvo = partes.length - 1;
  if (partes.length >= 2 && CLITICOS[partes[alvo]]) alvo--;
  for (let k = 0; k < alvo; k++) base += silabasDe(partes[k]).sil.length;
  return base + silabasDe(partes[alvo]).ton;
}

// ------------------------------------------------------------------ análise de versos
/**
 * linhas: versos de UM turno, na ordem. Um verso pontua quando sua última palavra rima (nível >= 1)
 * com a última palavra de um dos 3 versos anteriores (melhor nível; empate → o mais próximo).
 * pontos: perfeita 2, toante 1, +1 por acerto quando já são 3 ou mais versos seguidos rimando.
 * combo: maior sequência de versos seguidos presos por rima (2 = um par; 0 = nenhuma rima).
 */
export function analisarVersos(linhas) {
  const fins = (Array.isArray(linhas) ? linhas : []).map((l) => ultimaPalavra(String(l ?? '')));
  const rimas = [];
  let pontos = 0, combo = 0, seq = 0;
  for (let i = 0; i < fins.length; i++) {
    const p = fins[i];
    let melhor = 0, com = -1;
    if (p) {
      for (let j = i - 1; j >= 0 && j >= i - 3; j--) {
        if (!fins[j]) continue;
        const nv = nivelRima(p, fins[j]);
        if (nv > melhor) { melhor = nv; com = j; if (nv === 2) break; }
      }
    }
    if (melhor > 0) {
      seq++;
      const cadeia = seq + 1;
      rimas.push({ linha: i, com, nivel: melhor, palavra: p, par: fins[com] });
      pontos += melhor === 2 ? 2 : 1;
      if (cadeia >= 3) pontos += 1;
      if (cadeia > combo) combo = cadeia;
    } else if (p) {
      seq = 0;                                         // verso vazio não quebra a sequência
    }
  }
  return { rimas, pontos, combo };
}

// ------------------------------------------------------------------ dicionário
const PREFIXOS = ['re', 'des', 'in', 'im', 'i', 'a', 'anti', 'super', 'sobre', 'sub', 'pre', 'pré', 'co', 'contra', 'auto',
  'semi', 'ex', 'inter', 'entre', 'ultra', 'mega', 'hiper', 'micro', 'mini', 'multi', 'bi', 'tri', 'pós', 'pro', 'neo',
  'pseudo', 'tele', 'bem', 'mal', 'en', 'em', 'es', 'dis', 'trans', 'com', 'con'];
function mesmaFamilia(a, b) {
  // "fazer" × "refazer"/"desfazer": mesma palavra com prefixo — rima pobre, some da lista
  let longa = a, curta = b;
  if (b.length > a.length) { longa = b; curta = a; }
  if (longa.length === curta.length || !longa.endsWith(curta) || curta.length < 4) return false;
  let pre = longa.slice(0, longa.length - curta.length);
  if (pre.endsWith('-')) pre = pre.slice(0, -1);
  return PREFIXOS.includes(pre);
}

// palavras sem graça como tema de improviso
const SEM_GRACA = new Set(('para como mais mas pelo pela pelos pelas isso esse essa esses essas este esta estes estas aquele aquela ' +
  'aquilo dele dela deles delas meu minha meus minhas seu sua seus suas teu tua nosso nossa nossos nossas quem qual quais ' +
  'onde quando porque pois porém também ainda apenas mesmo mesma muito muita muitos muitas pouco pouca todo toda todos todas ' +
  'tudo nada cada outro outra outros outras algum alguma alguns algumas nenhum nenhuma qualquer quanto quanta tanto tanta ' +
  'entre sobre desde durante contra após antes depois então assim aqui aquilo você vocês eles elas nós dele comigo contigo ' +
  'está estão estava estavam estou esteve estar foram fosse sendo sido será seria seriam eram tinha tinham tenho temos tiver ' +
  'teve houve havia fazer feito pode podem podia poderia deve devem sobre através além aliás talvez quase sempre nunca agora ' +
  'hoje ontem amanhã logo já lá cá ali isto numa nuns numas duma pros pras dessa desse desta deste nesta neste nessa nesse ' +
  'aquela àquele desses dessas destes destas nesses nessas nestes nestas daquele daquela naquele naquela àquela segundo conforme embora enquanto senão caso tais tal toda vai vão vou vem vêm veio vamos ser ter dos das nos ' +
  'nas aos às uma umas uns com sem por sob que não sim bem mal só era são tem têm foi sou num duns dum pra pro né tá tô cê').split(' '));
// monossílabos gramaticais: rimam "no papel", mas ninguém quer isso como sugestão
const NAO_SUGERIR = new Set(('de que se me te lhe lhes do da dos das no na nos nas o a os as um uma uns umas e em por com sem sob ' +
  'ao aos à às pro pra pros pras lo la los las to re pre eh el del ex mas ou num numa dum duma nuns numas né ah oh ih uh ' +
  'pelo pela pelos pelas àquele àquela àqueles àquelas àquilo the of and in on is it for you my an at be by or').split(' '));
const PESADAS = new Set('puta puto caralho porra merda bosta cacete foda foder fodeu fodido fodida cu buceta xoxota piroca pica rola pau putaria tesão bunda peito peitos safada vagabunda'.split(' '));

/**
 * Monta o dicionário a partir do texto de palavras.txt (uma palavra por linha, da mais comum
 * para a mais rara). opcoes.adiar = true devolve o objeto sem indexar (use `indexar(ms)` em fatias).
 */
export function criarDicionario(texto, opcoes) {
  const palavras = [];
  const posicao = new Map();
  for (const bruta of String(texto).split('\n')) {
    const p = bruta.trim();
    if (p && !posicao.has(p)) { posicao.set(p, palavras.length); palavras.push(p); }
  }
  const total = palavras.length;
  const idP = new Map(), idT = new Map();      // chave → número
  const gruposP = [], gruposT = [];            // número → posições (crescentes = mais comuns primeiro)
  const chP = new Int32Array(total).fill(-1), chT = new Int32Array(total).fill(-1);
  const timbres = new Uint8Array(total);        // 0 '' · 1 aberto · 2 fechado
  let feito = 0;
  let semAc = null;                             // forma sem acento → posição da mais comum

  function indexarAte(limite, prazo) {
    while (feito < limite) {
      const lote = Math.min(limite, feito + 512);
      for (; feito < lote; feito++) {
        const r = calcular(palavras[feito], true);
        if (!r) continue;
        let a = idP.get(r.P);
        if (a === undefined) { a = gruposP.length; idP.set(r.P, a); gruposP.push([]); }
        gruposP[a].push(feito); chP[feito] = a;
        let b = idT.get(r.T);
        if (b === undefined) { b = gruposT.length; idT.set(r.T, b); gruposT.push([]); }
        gruposT[b].push(feito); chT[feito] = b;
        timbres[feito] = r.timbre === 'a' ? 1 : r.timbre === 'f' ? 2 : 0;
      }
      if (prazo && Date.now() >= prazo) break;
    }
    return feito >= total;
  }

  function resolver(p) {
    // devolve a grafia do dicionário para o que a pessoa digitou ("coracao" → "coração")
    const w = limpar(p);
    if (!w) return '';
    const pos = posicao.get(w);
    if (RE_ACENTO.test(w)) return w;
    if (!semAc) {
      semAc = new Map();
      for (let i = 0; i < total; i++) {
        const q = palavras[i];
        if (!RE_TEM_DIACRITICO.test(q)) continue;
        const s = semAcento(q);
        if (!semAc.has(s)) semAc.set(s, i);
      }
    }
    const alt = semAc.get(w.indexOf('ç') >= 0 ? w.replace(/ç/g, 'c') : w);
    if (alt !== undefined && (pos === undefined || alt * 8 < pos)) return palavras[alt];
    if (pos !== undefined) return w;
    const r = info(w);
    return r ? r.forma : w;
  }

  const dic = {
    get tamanho() { return total; },
    get indexadas() { return feito; },
    /** Indexa por até `ms` milissegundos (0 = tudo de uma vez). Devolve true quando terminou. */
    indexar(ms) { return indexarAte(total, ms ? Date.now() + ms : 0); },
    tem(p) { return posicao.has(limpar(p)); },
    /** Posição na lista de frequência (0 = mais comum) ou -1. */
    posicao(p) { const i = posicao.get(limpar(p)); return i === undefined ? -1 : i; },
    resolver,
    buscar(p, { limite = 60 } = {}) {
      if (feito < total) indexarAte(total, 0);
      const palavra = resolver(p);
      const vazio = { palavra, conhecida: false, perfeitas: [], toantes: [] };
      if (!palavra) return vazio;
      const pos = posicao.get(palavra);
      const r = pos !== undefined ? calcular(palavra, true) : info(palavra);
      if (!r) return vazio;
      const tb = r.timbre === 'a' ? 1 : r.timbre === 'f' ? 2 : 0;
      const gp = idP.get(r.P), gt = idT.get(r.T);
      const perfeitas = [], rebaixadas = [];
      if (gp !== undefined) {
        for (const i of gruposP[gp]) {
          if (i === pos) continue;
          const q = palavras[i];
          if (q === r.forma || q.length < 2 || NAO_SUGERIR.has(q) || mesmaFamilia(q, palavra)) continue;
          if (tb && timbres[i] && timbres[i] !== tb) { if (rebaixadas.length < limite) rebaixadas.push(i); continue; }
          perfeitas.push(q);
          if (perfeitas.length >= limite) break;
        }
      }
      const toantes = [];
      const lista = gt !== undefined ? gruposT[gt] : [];
      let a = 0, b = 0;
      while (toantes.length < limite && (a < rebaixadas.length || b < lista.length)) {
        while (b < lista.length && (chP[lista[b]] === gp || lista[b] === pos)) b++;
        let i;
        if (a < rebaixadas.length && (b >= lista.length || rebaixadas[a] < lista[b])) i = rebaixadas[a++];
        else if (b < lista.length) i = lista[b++];
        else break;
        const q = palavras[i];
        if (q !== r.forma && q.length > 1 && !NAO_SUGERIR.has(q) && !mesmaFamilia(q, palavra)) toantes.push(q);
      }
      return { palavra, conhecida: pos !== undefined, perfeitas, toantes };
    },
    /** Palavra comum, boa como tema de improviso (tem pelo menos algumas rimas perfeitas). */
    aleatoria({ topo = 4000, min = 4, rng = Math.random } = {}) {
      const teto = Math.max(1, Math.min(topo, total));
      indexarAte(teto, 0);
      let reserva = '';
      for (let t = 0; t < 80; t++) {
        const i = Math.floor(rng() * teto);
        const q = palavras[i];
        if (q.length < min || q.indexOf('-') >= 0) continue;
        if (SEM_GRACA.has(q) || NAO_SUGERIR.has(q) || PESADAS.has(q) || q.endsWith('mente')) continue;
        if (q.length > 9 && silabasDe(q).sil.length > 4) continue;      // tema curto é melhor de rimar
        if (!reserva) reserva = q;
        const g = chP[i];
        if (g >= 0 && gruposP[g].length >= 5) return q;
      }
      return reserva || palavras[0] || '';
    },
    /** Autocompletar por prefixo (ignora acentos), mais comuns primeiro. */
    sugestoes(prefixo, n = 8) {
      const w = limpar(prefixo);
      const out = [];
      if (!w) return out;
      const cru = semAcento(w), c0 = cru[0];
      const exato = RE_TEM_DIACRITICO.test(w);          // digitou acento: só prefixo literal
      for (let i = 0; i < total && out.length < n; i++) {
        const q = palavras[i];
        if (q.length < w.length || (SEM[q[0]] || q[0]) !== c0) continue;
        if (q.startsWith(w) || (!exato && semAcento(q).startsWith(cru))) out.push(q);
      }
      return out;
    },
  };
  if (!(opcoes && opcoes.adiar)) indexarAte(total, 0);
  return dic;
}

let carregando = null;
/**
 * Baixa e indexa o dicionário (uma vez só; chamadas seguintes devolvem o mesmo objeto).
 * A indexação é feita em fatias curtas para não travar a tela do celular.
 */
export function carregarDicionario(url) {
  if (!carregando) {
    carregando = (async () => {
      const alvo = url || new URL('../data/palavras.txt', import.meta.url);
      const resp = await fetch(alvo);
      if (!resp.ok) throw new Error('Não deu para baixar o dicionário (' + resp.status + ')');
      const dic = criarDicionario(await resp.text(), { adiar: true });
      while (!dic.indexar(12)) await new Promise((ok) => setTimeout(ok, 0));
      return dic;
    })();
    carregando.catch(() => { carregando = null; });
  }
  return carregando;
}
