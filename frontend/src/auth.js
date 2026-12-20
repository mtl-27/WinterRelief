import { confirmSignUp, fetchAuthSession, getCurrentUser, signIn, signInWithRedirect, signOut, signUp } from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'

export async function getAuthenticatedUser(forceRefresh = false) {
  const [user, session] = await Promise.all([getCurrentUser(), fetchAuthSession(forceRefresh ? { forceRefresh: true } : undefined)])
  const claims = session.tokens?.idToken?.payload ?? {}
  let groups = claims['cognito:groups'] ?? []
  if (typeof groups === 'string') {
    try { groups = JSON.parse(groups) } catch { groups = [groups] }
  }
  const roleTokens = Array.isArray(groups) ? groups.flatMap(group => typeof group === 'string' ? group.match(/[A-Za-z]+/g) || [] : []) : []
  return { ...user, email: claims.email, name: claims.name || claims.email || user.username, claims, groups, role: roleTokens.includes('DonationCenters') ? 'centre' : roleTokens.includes('Volunteers') ? 'volunteer' : null }
}

export { fetchAuthSession, getCurrentUser, signInWithRedirect, signOut }
export { confirmSignUp, signIn, signUp }
export { Hub }
