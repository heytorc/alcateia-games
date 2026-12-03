/** Categorias prontas do Stop. O anfitrião escolhe entre elas e pode criar as suas. */
export const stopCategories = [
  'Nome',
  'Animal',
  'Cor',
  'Fruta',
  'CEP (cidade, estado ou país)',
  'Objeto',
  'Marca',
  'Profissão',
  'Comida',
  'Filme ou série',
  'Cantor ou banda',
  'Parte do corpo',
  'Esporte',
  'Personagem',
  'Minha sogra é…',
  'Time de futebol',
  'Novela',
  'Carro',
]

/** Selecionadas ao criar a sala. */
export const defaultStopCategories = stopCategories.slice(0, 6)

export const STOP_MIN_CATEGORIES = 3
export const STOP_MAX_CATEGORIES = 12
export const STOP_CATEGORY_MAX_LENGTH = 30
