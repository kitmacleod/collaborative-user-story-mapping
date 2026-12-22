import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins'
import { devCode, type Env } from './env'

export function signInWays(env: Env, url: URL) {
  return {
    google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    github: !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    email: !!devCode(env, url) || !!(env.EMAIL && env.EMAIL_FROM),
  }
}

/** False until the SQL in migrations has been run. Any other database trouble is a real error. */
export async function hasTables(env: Pick<Env, 'DB'>): Promise<boolean> {
  try {
    await env.DB.prepare('select 1 from board_member limit 1').all()
    return true
  } catch (error) {
    if (String(error).includes('no such table')) return false
    throw error
  }
}

/** Filled in when a sign-in code couldn't be sent. better-auth logs the error but still answers "success". */
export interface Mail { problem?: string }

export function auth(env: Env, url: URL, mail: Mail = {}) {
  if (!env.BETTER_AUTH_SECRET) throw new Error('BETTER_AUTH_SECRET is not set. See docs/put-it-online.md.')
  const fixed = devCode(env, url)
  const ways = signInWays(env, url)
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: url.origin,
    trustedOrigins: [url.origin],
    session: { expiresIn: 60 * 60 * 24 * 30 },
    socialProviders: {
      ...(ways.google && { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!, prompt: 'select_account' as const } }),
      ...(ways.github && { github: { clientId: env.GITHUB_CLIENT_ID!, clientSecret: env.GITHUB_CLIENT_SECRET! } }),
    },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    // A whole workshop signs in from one Wi-Fi address within a minute, so limits per address
    // are set for a room. Codes are also limited per email (sendCode) and die after 3 wrong tries.
    rateLimit: { enabled: !fixed, storage: 'database', window: 60, max: 600, customRules: { '/sign-in/social': { window: 60, max: 100 } } },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 3,
        storeOTP: 'hashed',
        rateLimit: { window: 60, max: 100 },
        ...(fixed && { generateOTP: () => fixed }),
        async sendVerificationOTP({ email, otp, type }) {
          if (fixed || type !== 'sign-in') return
          mail.problem = await sendCode(env, email, otp)
        },
      }),
    ],
  })
}

/** Returns what went wrong, or undefined when it was sent. */
async function sendCode(env: Env, email: string, otp: string): Promise<string | undefined> {
  const now = Date.now()
  await env.DB.prepare('delete from otp_send where at < ?').bind(now - 10 * 60_000).run()
  const sent = await env.DB.prepare('select count(*) as n from otp_send where email = ?').bind(email).first<{ n: number }>()
  if ((sent?.n ?? 0) >= 5) return 'We’ve sent several codes to that address. Wait 10 minutes and try again.'
  await env.DB.prepare('insert into otp_send (email, at) values (?, ?)').bind(email, now).run()
  try {
    await env.EMAIL!.send({
      from: { email: env.EMAIL_FROM!, name: 'Storywall' },
      to: email,
      subject: `${otp} is your Storywall code`,
      text: `Your Storywall sign-in code is ${otp}\n\nIt works for 10 minutes. If you didn't ask for it, ignore this email.`,
    })
  } catch (error) {
    console.error('Could not send a sign-in code', error)
    return 'We couldn’t send a code to that address. Check it, or sign in another way.'
  }
}
