/* Accounts and sessions, as better-auth expects them. */
create table if not exists "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);

create table if not exists "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table if not exists "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);

create table if not exists "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);

create table if not exists "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index if not exists "session_userId_idx" on "session" ("userId");

create index if not exists "account_userId_idx" on "account" ("userId");

create index if not exists "verification_identifier_idx" on "verification" ("identifier");

/* One row per sign-in code sent, so one address cannot be flooded. */
create table if not exists otp_send (email text not null, at integer not null);
create index if not exists otp_send_email on otp_send (email, at);

/* Which maps exist and who may open them. The map contents live in the BoardRoom Durable Object. */
create table if not exists board (
  id text primary key,
  title text not null,
  owner_id text not null references "user" (id) on delete cascade,
  join_code text not null unique,
  created_at integer not null
);
create table if not exists board_member (
  board_id text not null references board (id) on delete cascade,
  user_id text not null references "user" (id) on delete cascade,
  joined_at integer not null,
  primary key (board_id, user_id)
);
create index if not exists board_member_user on board_member (user_id);
