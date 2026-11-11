/* Audácia · quiz "Sua academia está pronta pra janeiro?" (campanha Janeiro 2027).
 * TODO O TEXTO E TODA A PONTUAÇÃO MORAM AQUI. A regra (logica/motor.js) só lê este arquivo.
 *
 * Fonte: pasta "Campanha Janeiro 2027" nos Arquivos da plataforma (docs 01, 03 e 04, de 10/11/2026).
 * As perguntas seguem os três vídeos da série: ser a primeira opção (novembro e dezembro), dar conta
 * da procura (janeiro) e fazer o aluno ficar (fevereiro e março). O checklist do fim é o texto do
 * doc 04, e cada item que tem pergunta vem marcado pela resposta.
 *
 * Depois de editar:
 *   node publicar.mjs              testes, monta e sobe a prévia em audacia-janeiro.pages.dev
 *   (mudou pergunta, opção ou ponto? suba também o servidor: ver LEIA.md, "Servidor")
 *
 * Palavras que mudam com o tipo de negócio (resposta da primeira pergunta):
 *   {neg} sua academia · {Neg} Sua academia · {no_neg} na sua academia · {do_neg} da sua academia
 *   {pra_neg} pra sua academia · {esse_neg} essa academia · {o_meu} a minha academia
 *   {pro_meu} pra minha academia · {mes} novembro/dezembro/janeiro (mês de hoje)
 *   Masculino sai sozinho: "seu box", "no seu estúdio", "pro meu box".
 *
 * Pontos: cada opção de pergunta com `pilar` vale 0, 1 ou 2. `achado` é a frase que aparece no
 * resultado quando a resposta ficou abaixo de 2 (as duas mais fracas viram "o que mais pesa").
 */
export default {
  versao: 'v2 · 11/11/2026 (perguntas 2 e 3 ajustadas na revisão)',

  /* ── tipos de negócio (primeira pergunta): o gênero decide sua/seu, na/no, pra/pro ── */
  tipos: {
    academia: { genero: 'f', nome: 'academia' },
    box: { genero: 'm', nome: 'box' },
    estudio: { genero: 'm', nome: 'estúdio' },
    escola: { genero: 'f', nome: 'escola' },
    clinica: { genero: 'f', nome: 'clínica' },
    outro: { genero: 'm', nome: 'negócio' },
  },
  tipoPadrao: 'academia', // até a pessoa responder a primeira pergunta

  /* ── abertura ─────────────────────────────────────────────────────────────────────────────── */
  abertura: {
    contagem: 'Faltam {dias} dias pra janeiro', // {dias} sai do relógio de São Paulo até 01/01/2027
    contagemUmDia: 'Falta 1 dia pra janeiro',
    contagemPassou: 'Janeiro chegou',
    titulo: 'Sua academia está pronta pra janeiro?',
    destaque: 'janeiro', // trecho do título em amarelo
    apoio: 'Entre janeiro e março, muita gente decide começar ou voltar a treinar. Em dois minutos, veja se a sua academia vai ser lembrada, dar conta de quem chega e fazer o aluno ficar.',
    linha: '12 perguntas · 2 minutos · checklist no fim',
    botao: 'Fazer o teste',
  },

  /* prévia do link (Instagram, WhatsApp). A imagem og.png é gerada deste título pelo montar.mjs */
  compartilhamento: {
    titulo: 'Sua academia está pronta pra janeiro?',
    descricao: 'Teste de 2 minutos para donos de academia e estúdio. No fim, o checklist de janeiro marcado com as suas respostas.',
    tituloAba: 'Pronto pra janeiro? · Audácia',
  },

  /* ── os três momentos (as três partes do teste e do resultado) ── */
  pilares: {
    lembrada: {
      nome: 'Ser a primeira opção',
      quando: 'Novembro e dezembro',
      capitulo: 'Quem decide treinar em janeiro não pesquisa do zero. Procura primeiro quem já conhece.',
      vaza: 'Quando a pessoa decidir treinar, {neg} corre o risco de não ser a primeira que ela lembra. E quem não é lembrado entra na briga pelo preço.',
    },
    atender: {
      nome: 'Dar conta da procura',
      quando: 'Janeiro',
      capitulo: 'Entre janeiro e março a procura aumenta, e a recepção continua do mesmo tamanho.',
      vaza: 'A procura vai chegar, e o caminho entre a primeira mensagem e a matrícula ainda deixa gente pelo meio. Quem demora pra ter resposta não espera: vai treinar no concorrente.',
    },
    ficar: {
      nome: 'Fazer o aluno ficar',
      quando: 'Fevereiro e março',
      capitulo: 'Matricular é só metade. Quem entra em janeiro e não cria o hábito some em março.',
      vaza: 'Quem entrar em janeiro corre o risco de sumir em março. E quem perde em março quem entrou em janeiro não está crescendo, está só repondo quem sai.',
    },
  },
  /* empate na nota mais fraca: vence o primeiro desta lista */
  desempateFuro: ['atender', 'ficar', 'lembrada'],

  /* ── perguntas, na ordem em que aparecem ──────────────────────────────────────────────────── */
  ordem: ['T1', 'L1', 'L2', 'L3', 'A0', 'A1', 'A2', 'A3', 'A4', 'F1', 'F2', 'F3'],

  perguntas: {
    T1: {
      tipo: 'tipo', // não vale ponto: escolhe as palavras do resto do teste
      rotulo: 'Antes de começar',
      titulo: 'Que tipo de negócio é o seu?',
      opcoes: [
        { id: 'academia', texto: 'Academia' },
        { id: 'box', texto: 'Box de CrossFit ou HYROX' },
        { id: 'estudio', texto: 'Estúdio de pilates, funcional ou yoga' },
        { id: 'escola', texto: 'Escola de natação, luta ou dança' },
        { id: 'clinica', texto: 'Clínica ou fisioterapia esportiva' },
        { id: 'outro', texto: 'Outro negócio de wellness' },
      ],
    },

    /* parte 1: ser a primeira opção (vídeo 1) */
    L1: {
      pilar: 'lembrada',
      /* 11/11, revisão dele: "pra quem é a escolha certa" dentro de "se alguém do bairro perguntar" ficou
         confuso. Virou a pergunta direta do doc 03 ("por que escolhem vocês"), com respostas fechadas. */
      titulo: 'Por que alguém escolhe {neg} e não outro lugar?',
      opcoes: [
        { id: 'sim_tudo', texto: 'Por um motivo claro, e a gente fala disso em tudo', pontos: 2 },
        { id: 'nao_aparece', texto: 'Tem um motivo claro, mas ele não aparece no que a gente posta', pontos: 1, achado: 'O motivo pra escolher {neg} não aparece no que vocês postam' },
        { id: 'preco_perto', texto: 'Pelo preço ou porque é perto', pontos: 0, achado: 'Hoje o motivo pra escolher {neg} é preço ou distância, e aí quem cobrar menos leva o aluno' },
        { id: 'nunca_pensei', texto: 'Nunca parei pra pensar nisso', pontos: 0, achado: 'Ainda não está claro por que alguém escolhe {neg}' },
      ],
    },
    L2: {
      pilar: 'lembrada',
      titulo: 'Pra quem mora perto, com que frequência {neg} aparece com algo que ajuda ou agrega, e não só com oferta de plano?', // "ou agrega": pedido dele, 11/11
      opcoes: [
        { id: 'semana', texto: 'Toda semana: dica, treino, história de aluno', pontos: 2 },
        { id: 'as_vezes', texto: 'De vez em quando, sem ritmo certo', pontos: 1, achado: '{Neg} aparece sem ritmo pra quem mora perto' },
        { id: 'promocao', texto: 'Quase só quando tem promoção', pontos: 0, achado: '{Neg} só aparece quando tem promoção' },
        { id: 'quase_nao', texto: 'Quase não aparece', pontos: 0, achado: 'Quem mora perto quase não vê {neg}' },
      ],
    },
    L3: {
      pilar: 'lembrada',
      titulo: 'Você tem a lista de ex-alunos e de quem pediu informação nos últimos meses?',
      opcoes: [
        { id: 'vou_chamar', texto: 'Tenho, e vou chamar antes de janeiro', pontos: 2 },
        { id: 'parada', texto: 'Tenho, mas nunca usei', pontos: 1, achado: 'A lista de ex-alunos está parada, e janeiro é quando eles mais pensam em voltar' },
        { id: 'nao_tenho', texto: 'Não tenho essa lista', pontos: 0, achado: 'Não existe lista de ex-alunos pra chamar antes de janeiro' },
      ],
    },

    /* parte 2: dar conta da procura (vídeo 2) */
    A0: {
      pilar: 'atender',
      tipo: 'numero', // não vale ponto: alimenta a conta do WhatsApp no resultado
      titulo: 'Num dia normal, quantas pessoas novas chamam {neg} no WhatsApp ou no direct?',
      apoio: 'Pode ser um chute. Somando todas as unidades.',
      minimo: 1,
      maximo: 100,
      inicial: 15,
      sufixo: 'por dia',
      conta: 'Se cada conversa levar {min} minutos, são {horas} por dia só respondendo.',
      botao: 'Continuar',
      naoSei: 'Não sei dizer',
    },
    A1: {
      pilar: 'atender',
      titulo: 'Em janeiro, quem vai responder essas mensagens?',
      opcoes: [
        { id: 'time', texto: 'Uma pessoa ou um time só pra isso', pontos: 2 },
        { id: 'recepcao', texto: 'A recepção, entre um atendimento e outro no balcão', pontos: 1, achado: 'O WhatsApp fica com a recepção, junto com o balcão' },
        { id: 'eu', texto: 'Eu mesmo, quando dá', pontos: 0, achado: 'O WhatsApp depende de você ter tempo' },
        { id: 'ninguem', texto: 'Ainda não pensei nisso', pontos: 0, achado: 'Ninguém definiu quem cuida do WhatsApp em janeiro' },
      ],
    },
    A2: {
      pilar: 'atender',
      titulo: 'No horário de pico, em quanto tempo a pessoa recebe a primeira resposta?',
      opcoes: [
        { id: 'minutos', texto: 'Em minutos', pontos: 2 },
        { id: 'horas', texto: 'Em algumas horas', pontos: 1, achado: 'No pico, a primeira resposta leva horas' },
        { id: 'dia_seguinte', texto: 'Às vezes só no dia seguinte', pontos: 0, achado: 'Tem mensagem que só é respondida no dia seguinte' },
        { id: 'nunca_medi', texto: 'Nunca medi', pontos: 0, achado: 'Ninguém sabe quanto tempo a primeira resposta leva' },
      ],
    },
    A3: {
      pilar: 'atender',
      titulo: 'Quando a pessoa pergunta o preço, o que acontece?',
      opcoes: [
        { id: 'convida_data', texto: 'A gente conversa e convida pra conhecer, com dia e hora', pontos: 2 },
        { id: 'convida_solto', texto: 'Manda o preço e convida pra passar quando quiser', pontos: 1, achado: 'O convite pra conhecer vai sem dia e hora' },
        { id: 'so_preco', texto: 'Manda o preço e espera', pontos: 0, achado: 'Quem pergunta o preço recebe só o preço, e vai comparar com o concorrente' },
      ],
    },
    A4: {
      pilar: 'atender',
      titulo: 'Quem perguntou e não fechou volta a ser chamado?',
      opcoes: [
        { id: 'sempre', texto: 'Sempre, tem dia certo pra isso', pontos: 2 },
        { id: 'quando_lembra', texto: 'Às vezes, quando alguém lembra', pontos: 1, achado: 'Quem perguntou e sumiu só é chamado quando alguém lembra' },
        { id: 'nao', texto: 'Não', pontos: 0, achado: 'Quem perguntou e sumiu não é chamado de novo' },
      ],
    },

    /* parte 3: fazer o aluno ficar (vídeo 3) */
    F1: {
      pilar: 'ficar',
      titulo: 'Na primeira semana do aluno novo, o que acontece?',
      opcoes: [
        { id: 'recebe', texto: 'O professor se apresenta, explica como funciona e apresenta ele pra outros alunos', pontos: 2 },
        { id: 'depende', texto: 'Depende do professor que pegar', pontos: 1, achado: 'Receber bem o aluno novo depende do professor' },
        { id: 'se_vira', texto: 'Ele faz a matrícula e se vira', pontos: 0, achado: 'O aluno novo chega e se vira sozinho' },
      ],
    },
    F2: {
      pilar: 'ficar',
      titulo: 'No fim da primeira e da segunda semana, alguém pergunta o que ele está achando?',
      opcoes: [
        { id: 'rotina', texto: 'Sim, é rotina', pontos: 2 },
        { id: 'se_cruzar', texto: 'Às vezes, se cruzar com ele', pontos: 1, achado: 'Perguntar como o aluno novo está não é rotina' },
        { id: 'nao', texto: 'Não', pontos: 0, achado: 'Ninguém pergunta ao aluno novo o que ele está achando' },
      ],
    },
    F3: {
      pilar: 'ficar',
      titulo: 'Quando um aluno fica uma semana sem aparecer, vocês percebem?',
      opcoes: [
        { id: 'chama', texto: 'Sim, e alguém chama ele', pontos: 2 },
        { id: 'sistema', texto: 'O sistema mostra, mas ninguém chama', pontos: 1, achado: 'O sistema mostra quem sumiu, mas ninguém chama' },
        { id: 'cancela', texto: 'Só quando ele cancela', pontos: 0, achado: 'Vocês só percebem que o aluno sumiu quando ele cancela' },
      ],
    },
  },

  /* ── faixas do resultado (pela soma dos pontos, de 0 a 20) ── */
  faixas: [
    {
      id: 'caro',
      ate: 8,
      titulo: 'Janeiro vai sair caro.',
      texto: 'A procura vai chegar, e boa parte vai se perder entre a primeira mensagem e a matrícula.',
      rotuloAchados: 'O que mais pesa no seu resultado',
      fechoAchados: 'Comece por essas duas ainda em {mes}.',
    },
    {
      id: 'furo',
      ate: 15,
      titulo: 'Tem base, mas tem furo.',
      texto: 'Uma parte do caminho funciona, e outra deixa aluno escapar.',
      rotuloAchados: 'Seus pontos fracos',
      fechoAchados: 'Dá pra arrumar os dois antes de janeiro, e o checklist abaixo mostra como.',
    },
    {
      id: 'pronto',
      ate: 20,
      titulo: 'Pronto pra janeiro.',
      texto: '{Neg} já faz a maior parte do que janeiro pede. O próximo passo é fazer quem entra em janeiro ainda estar treinando em abril.',
      rotuloAchados: 'O que ainda dá pra apertar',
      fechoAchados: '',
    },
  ],

  /* ── a conta do WhatsApp (sai da pergunta A0 e da A1) ── */
  conta: {
    rotulo: 'A conta do seu WhatsApp',
    minutosPorConversa: 10,
    hoje: '{n} conversas novas por dia. Se cada uma levar {min} minutos, são {horas} só respondendo.',
    pergunta: 'E se em janeiro chegar',
    cenarios: [
      { id: 'mais20', texto: '20% a mais', fator: 1.2 },
      { id: 'mais50', texto: '50% a mais', fator: 1.5 },
      { id: 'dobro', texto: 'o dobro', fator: 2 },
    ],
    cenarioInicial: 'dobro',
    janeiro: 'por dia no WhatsApp',
    quem: {
      time: 'Confira se quem cuida disso dá conta desse volume.',
      recepcao: 'E é a recepção que faz isso, entre um atendimento e outro no balcão.',
      eu: 'E é você que faz isso, além de tocar {neg}.',
      ninguem: 'E ainda não está definido quem vai fazer isso.',
    },
    naoSei: 'Você ainda não sabe quantas pessoas chamam por dia. Esse é o primeiro número pra descobrir antes de janeiro: conte as conversas novas de uma semana e divida por sete.',
  },

  /* ── o checklist de janeiro (o brinde): texto do doc 04, com {o_meu} e {pro_meu} ──
   * `pergunta`: o item vem marcado pela resposta (2 pontos = feito, 1 = pela metade, 0 = falta).
   * Sem `pergunta`: o item vem em branco pra pessoa marcar. */
  checklist: {
    titulo: 'Seu checklist de janeiro',
    apoio: 'O que você já faz veio marcado pelas suas respostas. O resto dá pra fazer sozinho, e você vai marcando aqui.',
    estados: { feito: 'Já faz', metade: 'Pela metade', falta: 'Falta', livre: 'Confira' },
    contador: '{feitos} de {total} feitos',
    pdf: 'Salvar em PDF',
    grupos: [
      {
        pilar: 'lembrada',
        titulo: 'Ser a primeira que a pessoa lembra',
        quando: 'Novembro e dezembro',
        itens: [
          /* 11/11: os dois itens acompanham a pergunta 2 e a 3 reescritas na revisão dele */
          { id: 'frase', pergunta: 'L1', texto: 'Sei dizer em uma frase por que alguém escolhe {o_meu}, e falo disso em tudo' },
          { id: 'aparecer', pergunta: 'L2', texto: 'Apareço toda semana pra quem mora perto, com conteúdo que ajuda ou agrega, não só oferta de plano' },
          { id: 'ex_alunos', pergunta: 'L3', texto: 'Separei a lista de ex-alunos pra chamar antes de janeiro' },
          { id: 'amigo', texto: 'Dei aos alunos de hoje um motivo pra trazer um amigo' },
        ],
      },
      {
        pilar: 'atender',
        titulo: 'Dar conta de quem chega',
        quando: 'A partir de dezembro',
        itens: [
          { id: 'teste_pico', texto: 'Testei: mandei mensagem {pro_meu} como se fosse aluno, num horário de pico, e vi quanto demorou a resposta' },
          { id: 'respostas_prontas', texto: 'Tenho respostas prontas pras perguntas de sempre: preço, horário e como funciona' },
          { id: 'minutos', pergunta: 'A2', texto: 'A meta da equipe é responder em minutos, não em horas' },
          { id: 'convite', pergunta: 'A3', texto: 'Quem pergunta o preço recebe um convite com dia e hora pra conhecer ou fazer aula experimental' },
          { id: 'retorno', pergunta: 'A4', texto: 'Alguém volta a falar com quem perguntou e sumiu' },
          { id: 'quem_cuida', pergunta: 'A1', texto: 'Sei quem vai cuidar do WhatsApp em janeiro, se a recepção também atende o balcão' },
        ],
      },
      {
        pilar: 'ficar',
        titulo: 'Fazer o aluno ficar',
        quando: 'De janeiro em diante',
        itens: [
          { id: 'acolher', pergunta: 'F1', texto: 'Nas primeiras semanas, o professor se apresenta, explica como funciona e apresenta o aluno novo a outros alunos' },
          { id: 'perguntar', pergunta: 'F2', texto: 'No fim da primeira e da segunda semana, alguém pergunta o que ele está achando' },
          { id: 'sumiu', pergunta: 'F3', texto: 'Toda semana, olho quem ficou sete dias sem treinar, e a recepção chama' },
        ],
      },
    ],
    rodape: 'Janeiro vai trazer a procura de qualquer jeito. O que decide quantos viram aluno, e quantos ficam, é o que está nessa lista.',
  },

  /* ── captura ──────────────────────────────────────────────────────────────────────────────── */
  captura: {
    titulo: 'Seu resultado está pronto. De quem é {esse_neg}?',
    campos: {
      nome: 'Seu nome',
      whatsapp: 'WhatsApp',
      empresa: 'Nome {do_neg} ou @ do Instagram',
      cidade: 'Cidade',
      alunos: 'Alunos ativos, somando tudo',
      unidades: 'Unidades',
      conversa: 'Quer conversar 30 minutos com o Patrick sobre o resultado?',
    },
    alunos: ['Até 150', '150 a 400', '400 a 1.000', 'Mais de 1.000'],
    unidades: ['1', '2 a 4', '5 ou mais'], // as mesmas faixas do campo porte do CRM
    conversa: [
      { id: 'sim', texto: 'Quero' },
      { id: 'nao', texto: 'Agora não' },
    ],
    autorizacao: 'Autorizo a Audácia a usar esses dados para falar comigo sobre o resultado.',
    botao: 'Ver meu resultado',
    erro: 'Não deu pra enviar agora. Confira a conexão e tente de novo.',
    calculando: 'Montando o seu resultado',
  },

  /* ── resultado ────────────────────────────────────────────────────────────────────────────── */
  resultado: {
    /* menor % que aparece na tela (regra dele no quiz da receita, 13/10: zero parece erro). A conta
       por dentro não muda: o furo sai do número real, e o real vai pro CRM. */
    minimoExibido: 5,
    rotuloPronto: 'pronto pra janeiro',
    rotuloMapa: 'Suas respostas, item por item',
    legenda: { feito: 'Já faz', metade: 'Pela metade', falta: 'Falta' },
    seloFuro: 'Onde janeiro mais vaza',
    conversa: {
      pergunta: 'Seu negócio está crescendo, ou só repondo quem sai?',
      combinado: 'Combinado. O Patrick vai te chamar no WhatsApp pra marcar os 30 minutos.',
      convite: 'Se quiser, a gente conversa 30 minutos sobre como {neg} se prepara pra janeiro.',
      botao: 'Quero conversar',
      erro: 'Não deu pra enviar agora. Tente de novo em instantes.',
    },
    compartilhar: {
      botao: 'Mandar o teste pro sócio',
      texto: 'Fiz esse teste de 2 minutos sobre janeiro. Faz aí também:',
      copiado: 'Link copiado',
    },
    assinatura: 'Patrick, Audácia',
    slogan: 'Crescer exige audácia.',
  },

  /* ── medição (regra dele, 13/10/2026, páginas da própria Audácia): o tracker da Audácia sempre;
   * os outros só quando forem usados. false = decidido não usar. ── */
  medicao: {
    trackerKey: '531800281d17a03a5f799f5c4f04bb41', // tracker da Audácia (cliente Audácia na plataforma)
    googleTag: false, // entra quando houver anúncio no Google
    metaPixel: false, // entra quando o impulsionamento da série começar (doc 06)
    clarity: false, // sem gravação de tela; onde desistem sai do evento quiz_resposta
  },

  publicacao: {
    projeto: 'audacia-janeiro', // Cloudflare Pages: a prévia de revisão
    pasta: 'janeiro', // pasta no audacia-site, só quando ele aprovar (node publicar.mjs --dominio)
    url: 'https://audacia-janeiro.pages.dev/', // a prévia (node publicar.mjs)
    urlDominio: 'https://audacia.marketing/janeiro/', // o ar (node publicar.mjs --dominio, só com o ok dele)
    servidor: 'https://uwsrhlifgdpmkezduimk.supabase.co/functions/v1/audacia-quiz-janeiro',
  },
};
