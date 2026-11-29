#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gera site/data/palavras.txt (lista de palavras pt-BR, da mais comum para a mais rara)
e tools/acentos.gen.txt (formas sem acento -> forma acentuada, embutidas em site/js/rima.js).

Como rodar (a partir da raiz do projeto):
    npm install dictionary-pt-br            # dicionário hunspell (VERO)
    pip install msgpack
    pip download wordfreq==3.1.1 --no-deps -d tools/.wl/wf
    python3 tools/build-wordlist.py

Fontes e licenças
  * Frequência das palavras: pacote `wordfreq` 3.1.1 (Robyn Speer / LuminosoInsight),
    arquivo large_pt.msgpack.gz. Código Apache-2.0; os DADOS são CC-BY-SA 4.0
    (derivados de Wikipedia, OpenSubtitles, Twitter, Reddit, Google Books etc.).
    Daqui só usamos a ORDEM de frequência.
  * Validação ortográfica: npm `dictionary-pt-br` 2.0.1 = dicionário VERO 3.2 do
    projeto BrOffice/LibreOffice (Raimundo Santos Moura e colaboradores),
    licença LGPL-3.0 OU MPL-2.0. As flexões são geradas aqui a partir do .aff/.dic.
  * Gírias / vocabulário de hip-hop: lista própria deste script (GIRIAS).
  * LETRA: ~1.000 palavras "de letra de música" escolhidas à mão, que sobem na fila
    (posição ÷ 8). Fora isso a ordem é a de frequência do wordfreq.

A lista publicada é, portanto, um trabalho derivado: CC-BY-SA 4.0 (wordfreq) + LGPL/MPL (VERO).
"""
import gzip, os, re, sys, unicodedata, zipfile, glob, time

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WL = os.path.join(RAIZ, 'tools', '.wl')
DIC = os.path.join(RAIZ, 'node_modules', 'dictionary-pt-br', 'index.dic')
AFF = os.path.join(RAIZ, 'node_modules', 'dictionary-pt-br', 'index.aff')
SAIDA = os.path.join(RAIZ, 'site', 'data', 'palavras.txt')
SAIDA_ACENTOS = os.path.join(RAIZ, 'tools', 'acentos.gen.txt')

MAX_PALAVRAS = 110_000          # teto de palavras
MAX_BYTES = 1_280_000           # teto do arquivo
N_ACENTOS = 1500                # quantas formas "sem acento" embutir no rima.js

LETRAS = 'a-záàâãéêíóôõúüç'
RE_PALAVRA = re.compile(rf'^[{LETRAS}]+(?:-[{LETRAS}]+)*$')

# ---------------------------------------------------------------- wordfreq
def carregar_wordfreq():
    import msgpack
    wheels = glob.glob(os.path.join(WL, 'wf', 'wordfreq-*.whl'))
    if not wheels:
        sys.exit('Baixe o wordfreq: pip download wordfreq==3.1.1 --no-deps -d tools/.wl/wf')
    with zipfile.ZipFile(wheels[0]) as z:
        bruto = z.read('wordfreq/data/large_pt.msgpack.gz')
    dados = msgpack.unpackb(gzip.decompress(bruto), raw=False)
    assert dados[0].get('format') == 'cB', dados[0]
    freq = {}   # palavra -> centibéis negativos (0 = mais frequente)
    ordem = []
    for i, balde in enumerate(dados[1:]):
        for p in balde:
            if p not in freq:
                freq[p] = i
                ordem.append(p)
    return ordem, freq

# ---------------------------------------------------------------- hunspell (expansão própria, ciente de UTF-8)
def cond_regex(cond, sufixo):
    if cond == '.':
        return None
    out = []
    i = 0
    while i < len(cond):
        c = cond[i]
        if c == '[':
            j = cond.index(']', i)
            corpo = cond[i + 1:j]
            neg = corpo.startswith('^')
            if neg:
                corpo = corpo[1:]
            out.append('[' + ('^' if neg else '') + re.escape(corpo).replace('\\-', '-').replace('-', '\\-') + ']')
            i = j + 1
        elif c == '.':
            out.append('.')
            i += 1
        else:
            out.append(re.escape(c))
            i += 1
    corpo = ''.join(out)
    return re.compile(corpo + '$' if sufixo else '^' + corpo)

def carregar_aff():
    sfx, pfx, proibida = {}, {}, None
    with open(AFF, encoding='utf-8') as f:
        for linha in f:
            p = linha.split()
            if not p:
                continue
            if p[0] == 'FORBIDDENWORD':
                proibida = p[1]
            if p[0] not in ('SFX', 'PFX') or len(p) < 4:
                continue
            tipo, flag = p[0], p[1]
            alvo = sfx if tipo == 'SFX' else pfx
            if len(p) == 4 and p[2] in 'YN' and p[3].isdigit():
                alvo.setdefault(flag, {'cruza': p[2] == 'Y', 'regras': []})
                continue
            tira = '' if p[2] == '0' else p[2]
            poe = p[3]
            cont = ''
            if '/' in poe:
                poe, cont = poe.split('/', 1)
            poe = '' if poe == '0' else poe
            if '-' in poe or ' ' in poe:
                continue            # ênclises ("falar-me") não interessam para rima
            if tipo == 'SFX' and (tira, poe) in (('ar', 'á'), ('er', 'ê'), ('or', 'ô')):
                continue            # "amá", "vendê", "compô": só existem antes de -lo/-la
            cond = p[4] if len(p) > 4 else '.'
            alvo.setdefault(flag, {'cruza': True, 'regras': []})['regras'].append(
                (tira, poe, cond_regex(cond, tipo == 'SFX'), cont))
    return sfx, pfx, proibida

def expandir():
    """Conjunto de todas as formas minúsculas válidas (sem hífen de ênclise)."""
    sfx, pfx, proibida = carregar_aff()
    validas = set()
    add = validas.add
    with open(DIC, encoding='utf-8') as f:
        next(f)
        for linha in f:
            linha = linha.rstrip('\n')
            if not linha or ' ' in linha or '\t' in linha:
                continue
            if '/' in linha:
                base, flags = linha.split('/', 1)
            else:
                base, flags = linha, ''
            if base != base.lower():
                continue            # nomes próprios e siglas ficam de fora
            if proibida and proibida in flags:
                continue
            formas = [(base, True)]
            for fl in flags:
                bloco = sfx.get(fl)
                if not bloco:
                    continue
                for tira, poe, cond, cont in bloco['regras']:
                    if tira and not base.endswith(tira):
                        continue
                    if cond is not None and not cond.search(base):
                        continue
                    nova = (base[:-len(tira)] if tira else base) + poe
                    if nova != nova.lower():
                        continue
                    formas.append((nova, bloco['cruza']))
                    for fl2 in cont:    # sufixo sobre sufixo (um nível)
                        b2 = sfx.get(fl2)
                        if not b2:
                            continue
                        for t2, p2, c2, _ in b2['regras']:
                            if t2 and not nova.endswith(t2):
                                continue
                            if c2 is not None and not c2.search(nova):
                                continue
                            formas.append(((nova[:-len(t2)] if t2 else nova) + p2, b2['cruza']))
            for fl in flags:
                bloco = pfx.get(fl)
                if not bloco:
                    continue
                for tira, poe, cond, _ in bloco['regras']:
                    for forma, cruza in list(formas):
                        if forma is not base and not (cruza and bloco['cruza']):
                            continue
                        if tira and not forma.startswith(tira):
                            continue
                        if cond is not None and not cond.search(forma):
                            continue
                        formas.append((poe + forma[len(tira):], False))
            for forma, _ in formas:
                add(forma)
    return validas

# ---------------------------------------------------------------- listas curadas
# Gírias, oralidade e vocabulário de batalha/hip-hop que o corretor não conhece.
GIRIAS = """
mano mana truta parça parceiro brother bróder cria crias quebrada quebradas rolê rolês rolé zika zica braba brabo brabos
brabas chavoso chavosa chavosos chavosas maloca maloqueiro maloqueira maloqueiros favelado favelada bagulho bagulhos
parada paradas fita treta tretas trampo trampos trampar firmeza suave sussa de boa daora dahora maneiro maneira irado
irada sinistro sinistra pesadão pesadona pika foda fodão fodona fodástico cabuloso cabulosa monstro monstrão lenda
lendário mito mitou mitar lacrou lacrar lacre causar causou zoar zoeira zoeiras zuera zueira zoou zuou resenha resenhas
rima rimas rimar rimou rimando rimador rimadora rimadores rimei rimo rimamos rimaram rimava rimado rimada verso versos
versar estrofe estrofes refrão refrões punchline punchlines flow flows freestyle freestyles improviso improvisos
improvisar improvisou improvisando beat beats batida batidas instrumental mc mcs emicida rapper rappers rap raps trap
funk funks funkeiro funkeira funkeiros drill boombap grime hip hop hip-hop dj djs beatbox beatmaker cypher cyphers
batalha batalhas batalhar batalhou batalhando duelo duelos duelar plateia jurado jurados jurada juradas torcida
microfone microfones mic mics palco palcos show shows grito gritos gritar gritou gritaria vaia vaias aplauso aplausos
hype hypado hypada swag estilo estilosa estiloso vibe vibes love crush boy boys playboy playboys patricinha mauricinho
gang gangue gangues crew crews bonde bondes tropa tropas squad família fechamento aliado aliados aliada rival rivais
inimigo inimigos hater haters fake fakes falso falsa falsos falsas recalque recalcado recalcada inveja invejoso invejosa
otário otária otários vacilão vacilona vacilões vacilar vacilou vacilo vacilos comédia comédias pela-saco zé zé-povinho
pipoqueiro pipocou pipocar peidou peidar arregou arregar arregão amarelou amarelar tremeu fraco fraca fracote ruim
péssimo lixo fuleiro fuleira podre fedido chorão chorona mimado mimada moleque moleques moleca molecada menó menor
menores novinho novinha novinhos coroa coroas tiozão tiazona véi véio véia velho velha mermão irmão irmãos irmã
manin maninho maninha mina minas gata gatas gato gatos gatinha gatinho princesa rainha rei reis patrão patroa chefe
chefão chefona brabo dono dona donos cabuloso malandro malandra malandros malandragem esperto esperta ligeiro ligeira
ligado ligada ligados sagaz visão visões ideia ideias papo papos papo-reto reto reta responsa moral conceito respeito
humildade humilde sabedoria favela favelas periferia periferias comunidade comunidades morro morros beco becos viela
vielas quebra rua ruas esquina esquinas praça praças asfalto calçada laje lajes barraco barracos gueto guetos
zona norte sul leste oeste baile bailes fluxo fluxos pancadão paredão paredões som sons grave graves caixa caixas
tambor tambores tamborzão batuque batuques pandeiro samba sambas pagode pagodes forró sertanejo piseiro
grana granas dinheiro dindin bufunfa cascalho pila pilas conto contos real reais nota notas malote malotes ouro prata
corrente correntes cordão cordões anel anéis relógio relógios nave naves carrão carrões moto motos motoca grau
tênis boné bonés bermuda bermudas camisa camisas moletom moletons jaqueta jaquetas óculos juliet lupa lupas
dread dreads dreadlock dreadlocks trança tranças black blacks cabelo cabelos corte cortes degradê navalhado
tô tá tava tavam tamo tão cê cês ocê ocês né pra pro pras pros pru num numa nuns dum duma duns dumas
nóis nois nós noiz vamo bora simbora partiu fui falou valeu tmj fechou fechô suave beleza blz
ó óia ói oxe oxente uai tchê bah eita vixe vish aff afe ué uê hein hem ah oh eh ih uh opa epa oba eba
mó mor mow muito muita mucho pacas bagarai pra caramba caramba caraca caralho cacete porra merda bosta droga
puta puto putaria fudeu foder fodeu fodido fodida fodendo ferrou ferrar ferrado lascou lascar lascado
cu bunda bundão bundona raba rabão rabeta peito peitos pau pica piroca rola buceta xoxota xota tesão
safado safada safados safadas safadeza sacana sacanas sacanagem vagabundo vagabunda vagabundos vagabundas
doido doida doidos doidas doidão doidona maluco maluca malucos malucas louco louca loucos loucas pirado pirada
chapado chapada chapou chapar brisa brisas brisado brisada brisar brisou viajar viagem viagens viajou
beck becks baseado baseados fumaça fumaças erva breja brejas cerva cervas goró gole goles pinga cachaça
celular zap zapzap whats insta story stories live lives post posts like likes follow seguidores seguidor
internet wifi site sites app apps game games gamer gamers player players level levels boss noob noobs pro pros
top tops hit hits crush stalker shippar shippo shippou spoiler meme memes trollar trollou troll trolls
selfie selfies emoji emojis hashtag hashtags trend trends viral virais viralizou viralizar
ok okay yes yeah yo ei ô alô salve salves fala falae aê aí aew daê eae eaí coé qualé colé
tipo tipão bagulho negócio trem troço coisa coisas parada lance lances esquema esquemas
skate skates skatista skatistas surf surfe grafite grafites grafiteiro pixo pixos pichação pichações pichador
spray sprays tag tags bomb bombs crew stencil lambe lambe-lambe sticker stickers
basquete futebol fut pelada peladas golaço golaços craque craques drible dribles driblar driblou caneta
chapéu lençol gol gols golzinho bicicleta voleio pênalti escanteio zagueiro atacante goleiro
brasil brasis bahia rio são paulo sampa minas recife salvador brasília carioca cariocas paulista paulistas
baiano baiana baianos mineiro mineira mineiros gaúcho gaúcha nordestino nordestina nordestinos
jesus cristo deus deuses oxalá axé exu ogum iemanjá orixá orixás zumbi dandara palmares quilombo quilombos
quilombola quilombolas ancestral ancestrais ancestralidade preto preta pretos pretas negro negra negros negras
pretinho pretinha crespo crespa crespos cacheado cacheada
pop rock jazz blues reggae soul pizza web chat blog vlog link links email online offline mouse notebook laptop tablet
smartphone iphone android bluetooth download upload login logout backup software hardware pixel pix bit bits byte bytes
chip chips kit kits hot dog bacon ketchup milkshake whisky vodka drink drinks shot shots pub night vip look fashion
jeans short shorts cropped legging sexy fitness crossfit whey bike motoboy delivery uber shopping marketing ranking
feedback workshop coach startup freelancer job hobby stress relax happy weekend kpop anime otaku cosplay nerd geek
hacker youtuber youtubers streamer influencer tiktoker podcast playlist single remix feat cover backstage beatmaker
king queen boss baby lady money cash black white gold diamond fire ice street style gangster gangsta thug real
resistência militância militante consciência empoderado empoderada empoderamento representatividade
"""

# Vocabulário "de letra": palavras que compositor e MC usam de verdade para fechar verso.
# Elas sobem na fila (posição ÷ FATOR_LETRA) para aparecerem antes de "organização", "secretário"…
FATOR_LETRA = 8
LETRA = """
coração emoção canção paixão solidão ilusão razão perdão multidão escuridão união visão missão prisão ladrão campeão
irmão mão chão pão cão verão violão sertão oração trovão furacão dragão leão vilão traição revolução salvação maldição
inspiração gratidão tentação devoção contramão refrão patrão avião explosão confusão pressão tensão ambição lição
amor dor calor flor valor sabor temor rancor terror horror favor louvor pavor vigor fervor esplendor suor tambor cantor
sonhador vencedor perdedor lutador rimador trabalhador morador pescador caçador matador salvador criador traidor sofredor
amar cantar sonhar lutar chorar voar andar falar olhar pensar ganhar jogar rimar brilhar mudar parar ficar chegar voltar
lembrar esperar acreditar respeitar mar lugar luar lar altar celular
viver morrer vencer perder saber querer poder fazer dizer crescer correr sofrer entender aprender esquecer acontecer
amanhecer anoitecer prazer lazer mulher sentir sorrir partir fugir dormir seguir subir cair sair abrir existir resistir
desistir insistir
verdade cidade saudade liberdade felicidade amizade maldade bondade humildade lealdade realidade sociedade idade vontade
metade tempestade claridade eternidade igualdade dignidade sinceridade falsidade vaidade ansiedade oportunidade comunidade
gente mente frente quente presente ausente contente diferente inocente valente carente doente consciente paciente urgente
potente dente semente corrente ambiente serpente
momento sentimento pensamento movimento sofrimento talento vento lamento tormento alimento argumento conhecimento
esquecimento nascimento juramento atento lento violento sangrento ciumento
esperança lembrança criança confiança mudança vingança dança balança aliança herança segurança cobrança
consciência paciência violência ciência experiência resistência existência decadência inocência essência aparência
dia alegria poesia magia energia fantasia harmonia melodia agonia ousadia valentia covardia rebeldia sabedoria maioria
periferia mania folia correria gritaria ironia utopia bateria
quebrada parada madrugada estrada jornada caminhada risada porrada pancada facada rajada pegada balada jogada cilada
emboscada piada palhaçada rapaziada molecada calçada escada espada fada nada namorada amada apaixonada
lado passado pecado cuidado recado soldado culpado safado malvado coitado amado apaixonado cansado errado pesado ligado
chapado abusado folgado calado acordado preparado
dinheiro primeiro guerreiro parceiro maloqueiro funkeiro verdadeiro inteiro ligeiro cheiro brasileiro estrangeiro
prisioneiro pioneiro mensageiro cavaleiro roteiro isqueiro terreiro pandeiro desespero zero quero espero sincero
maneira besteira brincadeira bandeira fronteira carreira poeira fogueira cachoeira ladeira madeira cadeira carteira
companheira guerreira feira beira zoeira
favela janela estrela novela panela vela tela cela bela sequela mazela viela cautela aquarela passarela sentinela
cabelo castelo modelo martelo pesadelo duelo apelo selo gelo belo elo zelo chinelo
problema sistema tema poema cinema dilema lema esquema algema
rima cima clima prima estima autoestima
menina esquina rotina sina adrenalina gasolina disciplina oficina cortina neblina chacina doutrina
destino menino divino fino hino ensino assassino clandestino peregrino
caminho sozinho carinho vizinho ninho vinho passarinho espinho
vida saída ferida comida bebida corrida partida despedida subida descida medida querida perdida batida avenida torcida
sentido bandido perdido querido partido vencido ferido escondido esquecido proibido atrevido metido marido ouvido pedido
loucura cultura ternura amargura aventura ditadura censura tortura fartura postura altura figura pintura leitura
cintura frescura doçura bravura
futuro escuro muro duro puro seguro maduro apuro juro
real leal final legal moral fatal mortal total igual normal animal carnaval festival jornal sinal canal natal vendaval
temporal quintal capital imortal brutal genial mal sal
papel cruel fiel anel mel céu chapéu véu réu troféu cordel pincel quartel coronel aluguel pastel hotel
brasil mil fuzil gentil sutil funil barril perfil civil infantil juvenil hostil abril
viu sumiu partiu caiu saiu sentiu sorriu fugiu ouviu abriu subiu
rio frio vazio desafio navio fio tio arrepio assobio sombrio pavio desvio
meu seu eu deu morreu venceu perdeu aconteceu
falou chegou ganhou mudou parou ficou voltou acabou começou sonhou lutou chorou cantou jogou rimou brilhou
sei lei rei falei cheguei ganhei mudei fiquei voltei sonhei lutei chorei cantei joguei rimei
mais demais jamais paz capaz rapaz atrás voraz audaz eficaz cartaz gás aliás
vez talvez mês três freguês português timidez rapidez lucidez estupidez xadrez
nós voz feroz veloz atroz algoz após arroz
luz cruz jesus capuz conduz seduz reduz traduz produz
feliz país raiz nariz juiz cicatriz aprendiz atriz diz fiz quis
bem também ninguém alguém além refém trem vem tem quem cem amém porém
sim assim fim mim jardim ruim enfim motim capim
bom som tom dom batom um algum nenhum comum jejum irmã manhã amanhã maçã fã
gosto rosto desgosto posto agosto jogo fogo logo
bola escola cola sola viola gaiola esmola pistola sacola
hora agora embora senhora aurora demora fora chora melhora
história glória memória vitória trajetória escória
nome fome some consome ponte fonte horizonte monte ponto conto pronto tonto
mundo fundo profundo segundo vagabundo
luta disputa conduta escuta fruta minuto luto bruto astuto absoluto
rua lua nua crua sua tua chuva luva uva
chave nave grave suave breve leve neve greve
fato ato gato rato mato sapato retrato contato barato chato exato ingrato prata lata mata data gravata
abraço espaço pedaço palhaço cansaço laço traço braço aço graça praça raça taça desgraça fumaça ameaça cachaça
tanto canto santo manto pranto encanto espanto garganta planta santa
fama cama chama lama drama trama grama programa
ano mano humano plano engano oceano soberano tirano profano insano semana banana bacana grana cabana
cabeça peça pressa promessa começo preço apreço endereço tropeço
mesa surpresa defesa certeza beleza tristeza pobreza riqueza natureza fraqueza firmeza clareza pureza nobreza grandeza
gueto preto secreto concreto completo direto correto afeto caneta planeta poeta meta treta gaveta borboleta bicicleta
respeito peito jeito direito defeito efeito perfeito conceito preconceito suspeito leito
filha ilha trilha matilha armadilha maravilha pilha filho brilho trilho gatilho milho
batalha navalha falha medalha muralha canalha migalha tralha trabalho atalho baralho galho
escolha folha bolha olho molho punho testemunho rascunho sonho risonho medonho
montanha façanha campanha manha aranha tamanho ganho banho rebanho estranho senha lenha resenha
entrega sossego emprego apego cego ego amigo inimigo perigo castigo abrigo comigo contigo briga amiga barriga intriga
toque choque rock estoque enfoque pique moleque cheque leque breque
morte sorte forte norte corte arte parte crime time regime ciúme costume perfume volume cume
meio feio cheio passeio receio freio ideia plateia cadeia areia veia sereia aldeia noite açoite
verso flow beat mic rap funk trap freestyle improviso estrofe palco microfone morro beco asfalto baile fluxo caixa
batida levada cadência punchline cypher sangue lágrima alma corpo espírito derrota guerra medo coragem fé força ouro
mentira justiça polícia herói rainha trono coroa império reino povo nação terra inferno paraíso água ódio tristeza
""".split()

# Xingamentos de identidade (racistas, homofóbicos, capacitistas): nunca viram sugestão.
BLOQUEIO = set("""
viado viados viada viadas viadinho viadinhos viadão viadagem viadagens veadinho veadagem
bicha bichas bichinha bichinhas bichona bichonas bichice boiola boiolas boiolagem baitola baitolas
sapatão sapatões sapatona sapatonas traveco travecos maricas mariquinha mariquinhas marica
retardado retardada retardados retardadas mongoloide mongoloides mongol mongóis mongolão
aleijado aleijada aleijados aleijadas debiloide debiloides bixa bixas bixinha baianada
macacada crioulada negrada neguice pretalhada judiaria
""".split())

# Formas sem acento que são palavras comuns por si sós: nunca "corrigir" para a acentuada.
NAO_RESTAURAR = set('manha peca pecas peco forca forcas caca cacas taca tacas coco cocos bebe bebes '
                    'esta estas pais e da de do no nos as mas ai la'.split()) - {'la'}

# Únicas palavras de duas letras aceitas na lista.
DUAS_LETRAS = set('ai aí ar as às ás cá cê cu dá dê dó eu fã fé há ia ir já lá lã lê li má me mó na no nó nu oi ói os ou '
                  'pá pé pó pô rã ré se si só tá te ti tô tu ui um vá vã vê vi vó vô xô zé ao da de do em eh ah oh ih uh '
                  'né mc dj ok ei aê'.split())

RE_BLOQ = re.compile(r'^(viad(o|a|os|as|ão|ões|inh[oa]s?|agem|agens|ice)$|boiol|baitol|travec|mongol|retardad|aleijad)')

def sem_acento(p):
    """Tira todos os diacríticos (inclusive a cedilha): 'coração' -> 'coracao'."""
    d = unicodedata.normalize('NFD', p)
    return unicodedata.normalize('NFC', ''.join(c for c in d if unicodedata.category(c) != 'Mn'))

def main():
    t0 = time.time()
    ordem, freq = carregar_wordfreq()
    print(f'wordfreq: {len(ordem)} tokens', file=sys.stderr)
    validas = expandir()
    print(f'hunspell expandido: {len(validas)} formas ({time.time() - t0:.1f}s)', file=sys.stderr)

    girias = []
    for g in GIRIAS.split():
        g = g.strip().lower()
        if g and g not in girias:
            girias.append(g)
    giria_set = set(girias)

    def serve(p):
        if len(p) < 2 or len(p) > 22:
            return False
        if len(p) == 2 and p not in DUAS_LETRAS:
            return False            # "co", "mo", "ha"… lixo de corpus
        if not RE_PALAVRA.match(p):
            return False
        if p in BLOQUEIO or RE_BLOQ.match(p):
            return False
        if re.search(r'(.)\1\1', p):
            return False
        return True

    re_estranha = re.compile(r'[kwy]|([bdfghjlmnptvxz])\1|[^aeiouáéíóúâêôãõlmnrsxz]$')

    LETRA_SET = set(LETRA)
    lista, visto = [], set()
    for p in ordem:
        if p in visto or not serve(p):
            continue
        if p not in giria_set and p not in LETRA_SET and re_estranha.search(p):
            continue            # cara de palavra estrangeira/nome próprio
        if p in validas or p in giria_set or p in LETRA_SET:
            lista.append(p)
            visto.add(p)
    print(f'validadas: {len(lista)}', file=sys.stderr)

    # gírias que o wordfreq não trouxe entram numa posição intermediária (não no fim da fila)
    faltam = [g for g in girias if g not in visto and serve(g)]
    pos = min(12_000, len(lista))
    lista[pos:pos] = faltam
    visto.update(faltam)

    # palavras "de letra" sobem na fila
    letra = set(LETRA)
    chave = {p: (i / FATOR_LETRA if p in letra else i) for i, p in enumerate(lista)}
    lista.sort(key=lambda p: chave[p])
    print(f'letra: {sum(1 for p in lista if p in letra)} de {len(letra)} palavras impulsionadas', file=sys.stderr)
    print('  fora da lista:', ' '.join(sorted(letra - set(lista))), file=sys.stderr)

    # corta por quantidade e por tamanho
    lista = lista[:MAX_PALAVRAS]
    total = 0
    corte = len(lista)
    for i, p in enumerate(lista):
        total += len(p.encode('utf-8')) + 1
        if total > MAX_BYTES:
            corte = i
            break
    lista = lista[:corte]

    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    with open(SAIDA, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lista) + '\n')
    print(f'{SAIDA}: {len(lista)} palavras, {os.path.getsize(SAIDA)} bytes', file=sys.stderr)

    # --- formas sem acento -> acentuada (para quem digita "voce", "tambem", "musica")
    # Só entram quando a forma sem acento NÃO é palavra válida, ou é >= 25x mais rara (140 cB).
    na_lista = set(lista)
    pares, usado = [], set()
    for p in lista:
        s = sem_acento(p)
        if s == p or s in usado or '-' in p:
            continue
        if re.search(r'(ão|ões|ães|ável|ível|úvel)s?$', p) or p.endswith('áveis') or p.endswith('íveis'):
            continue            # cobertas por regra de sufixo no rima.js
        if s in NAO_RESTAURAR:
            continue
        ambigua = s in validas or s in giria_set
        if ambigua and freq.get(s, 10_000) - freq.get(p, 10_000) < 140:
            continue
        usado.add(s)
        pares.append(p)
        if len(pares) >= N_ACENTOS:
            break
    with open(SAIDA_ACENTOS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(' '.join(pares) + '\n')
    print(f'{SAIDA_ACENTOS}: {len(pares)} formas', file=sys.stderr)

    # embute a lista no rima.js (entre os marcadores)
    rima = os.path.join(RAIZ, 'site', 'js', 'rima.js')
    if os.path.exists(rima):
        fonte = open(rima, encoding='utf-8').read()
        novo, n = re.subn(r"/\*@@ACENTOS:INICIO@@\*/'[^']*'/\*@@ACENTOS:FIM@@\*/",
                          lambda m: "/*@@ACENTOS:INICIO@@*/'" + ' '.join(pares) + "'/*@@ACENTOS:FIM@@*/", fonte)
        if n == 1:
            open(rima, 'w', encoding='utf-8', newline='\n').write(novo)
            print(f'{rima}: lista de acentos atualizada', file=sys.stderr)
        else:
            print('AVISO: marcadores @@ACENTOS@@ não encontrados em rima.js', file=sys.stderr)

if __name__ == '__main__':
    main()
