import { readFileSync } from 'node:fs'
import type { ProductDto } from '../../src/entities/application/model/catalog'

const settings = JSON.parse(readFileSync(new URL('../../../backend/src/CreditCabinet.Api/appsettings.json', import.meta.url), 'utf8'))
export const catalogFixture: ProductDto[] = settings.LoanProducts.map((p: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(p).map(([key, value]) => [key[0].toLowerCase() + key.slice(1), value])))
export const policyFixture = { maxDebtLoad: settings.Decision.MaxDebtLoad }
