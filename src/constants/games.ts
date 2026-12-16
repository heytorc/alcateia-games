export type GameId = 'letters' | 'weight' | 'number' | 'password' | 'impostor' | 'time' | 'campo-minado' | 'reflexo' | 'proibidas' | 'provavel' | 'ordem' | 'batata' | 'stop' | 'chuta'

export type Game = {
  id: GameId
  title: string
  description: string
  color: string
  /** Nome curto para espaços estreitos (faixas da Home). */
  short?: string
  /** Jogado num aparelho só, sem sala. */
  local?: boolean
}

export const games: Game[] = [
  { id: 'impostor', title: 'Impostor', description: 'Descubra quem está jogando um jogo duplo.', color: '#d63031' },
  { id: 'campo-minado', title: 'Campo Minado', description: 'Distribua bombas e tente sobreviver no campo.', color: '#2ecc71' },
  { id: 'number', title: 'Cofre', description: 'Descubra o código antes dos outros e abra o cofre.', color: '#0984e3' },
  { id: 'stop', title: 'Stop', description: 'Uma letra, várias categorias: escreva antes do STOP!', color: '#e0243c' },
  { id: 'chuta', title: 'Quase Lá', description: 'Chute o número mais perto da resposta e aponte quem errou feio.', color: '#f5a623' },
  { id: 'batata', title: 'Batata quente', description: 'Agite o celular e passe a bomba antes que ela exploda.', color: '#ff4d6d', short: 'Batata' },
  { id: 'letters', title: 'Sortear letras', description: 'A letra certa para o desafio da vez.', color: '#6c5ce7', short: 'Letras', local: true },
  { id: 'weight', title: 'Sortear peso', description: 'Escolha um peso entre gramas e quilos.', color: '#00b894', short: 'Peso', local: true },
  { id: 'time', title: 'Tempo certo', description: 'Pare o cronômetro no segundo exato.', color: '#fdcb6e' },
  { id: 'password', title: 'Mega senha', description: 'Dê uma dica. Uma palavra. Acerte a senha!', color: '#e84393', local: true },
  { id: 'ordem', title: 'Ordem silenciosa', description: 'Joguem as cartas em ordem crescente sem falar.', color: '#a29bfe', short: 'Ordem' },
  { id: 'reflexo', title: 'Reflexo', description: 'Toque assim que o bife cair no pote do lobo.', color: '#ff6b6b' },
  { id: 'proibidas', title: 'Palavras proibidas', description: 'Descreva a palavra sem dizer as proibidas, em sala.', color: '#ff9f43', short: 'Proibidas' },
  { id: 'provavel', title: 'Quem seria mais provável?', description: 'Vote em quem da turma combina com a pergunta.', color: '#00cec9', short: 'Quem seria?' },
]
