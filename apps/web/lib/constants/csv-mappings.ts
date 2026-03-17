/**
 * Mapeamento de colunas CSV/XLSX para importação de contatos.
 *
 * Cada chave é um campo do sistema; o array contém variantes comuns
 * de nomes de coluna (case-sensitive) encontradas em planilhas exportadas
 * de ferramentas como Google Contacts, HubSpot, RD Station etc.
 */
export const CSV_COLUMN_MAPPINGS = {
  phone: [
    'Celular', 'celular', 'Telefone', 'telefone',
    'Phone', 'phone', 'waId', 'waid',
    'WhatsApp', 'whatsapp', 'Número', 'numero',
  ],
  name: ['Nome', 'nome', 'Name', 'name', 'Nome Completo'],
  email: ['E-mail', 'e-mail', 'Email', 'email'],
  tags: ['Tags', 'tags', 'Tag', 'tag'],
} as const;

/** Busca valor de coluna por qualquer variante de nome aceita */
export function findColumnValue(
  row: Record<string, string>,
  variants: readonly string[],
): string | undefined {
  for (const k of variants) {
    const v = row[k]?.trim();
    if (v) return v;
  }
  return undefined;
}
