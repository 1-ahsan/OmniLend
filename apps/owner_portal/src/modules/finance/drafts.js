import { snapshot } from '../auth/session.js'
import { canOpenDirectory } from '../auth/ownerRoutes.js'
import { validId } from '../branches/services/branchService.js'
import { apiRequest } from '../../services/apiClient.js'
import { money } from './finance.js'

const invalid = () => new Error('Unable to verify the draft.')
const denied = () => Object.assign(new Error('Draft access is restricted.'), { status: 403 })

function summary(row, session) {
  if (!validId(row?.id) || !validId(row.branchId) || !Number.isSafeInteger(row.version) || row.version < 1 ||
      !['number', 'string'].includes(typeof row.number) || !String(row.number).trim() ||
      (row.tenantId != null && row.tenantId !== session.user.tenantId)) throw invalid()
  const { id, branchId, number, version, createdAt, updatedAt } = row
  return { id, branchId, number, version, createdAt, updatedAt }
}

function participant(person) {
  if (person?.kind === 'existing') return 'Existing person · Identity masked'
  if (person?.kind === 'provisional') return 'Provisional person · Identity masked'
  throw invalid()
}

const options = signal => ({ dataEnvelope: true, cache: 'no-store', signal })

export async function draftPage({ page }, signal) {
  const session = snapshot().session
  if (!canOpenDirectory(session, '/sale-drafts')) throw denied()
  if (!Number.isSafeInteger(page) || page < 1) throw invalid()
  const { data } = await apiRequest('/sale-drafts?page=' + page + '&limit=20', options(signal))
  if (session !== snapshot().session) throw denied()
  if (!Array.isArray(data) || data.length > 20) throw invalid()
  return data.map(row => summary(row, session))
}

function commercialTerms(data) {
  if (!Array.isArray(data.items) || ![null, 'cash', 'installment'].includes(data.mode ?? null)) throw invalid()
  const { quote, mode } = data
  const terms = {
    mode, items: data.items.map(item => money(item?.sellingPrice)),
    months: Number.isSafeInteger(data.months) && data.months > 0 ? data.months : null,
  }
  if (quote === null) return terms
  if (!quote || !mode) throw invalid()
  terms.price = money(quote.sellingPrice)
  if (mode === 'installment') {
    if (!Array.isArray(quote.installments)) throw invalid()
    terms.minimum = money(quote.minimumDownPayment)
    terms.upfront = money(quote.downPayment)
    terms.balance = money(quote.balance)
    terms.schedule = quote.installments.map(({ fromMonth, toMonth, amount }) => {
      if (!Number.isSafeInteger(fromMonth) || !Number.isSafeInteger(toMonth) ||
        fromMonth < 1 || toMonth < fromMonth) throw invalid()
      return { fromMonth, toMonth, amount: money(amount) }
    })
  }
  return terms
}

export async function draftDetails({ id }, signal) {
  const session = snapshot().session
  if (!canOpenDirectory(session, '/sale-drafts/detail')) throw denied()
  if (!validId(id)) throw invalid()
  const path = '/sale-drafts/' + id
  const [{ data }, { data: terms }] = await Promise.all([
    apiRequest(path, options(signal)), apiRequest(path + '/commercial', options(signal)),
  ])
  if (snapshot().session !== session) throw denied()
  const draft = summary(data, session)
  if (draft.id !== id || terms?.id !== id || terms.version !== draft.version ||
      !Array.isArray(data.guarantors) || !Object.hasOwn(data, 'buyer')) throw invalid()
  return {
    ...draft, buyer: data.buyer === null ? 'Not selected' : participant(data.buyer),
    guarantors: data.guarantors.map(participant), terms: commercialTerms(terms),
  }
}
