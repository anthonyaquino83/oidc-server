// ─────────────────────────────────────────────────────────────────────────────
// src/oidc.config.js
// Configuração central do oidc-provider
// ─────────────────────────────────────────────────────────────────────────────

// Usuários em memória – adicione quantos precisar para seus testes
export const users = {
  user1: {
    id: "user1",
    email: "alice@example.com",
    email_verified: true,
    name: "Alice Souza",
    given_name: "Alice",
    family_name: "Souza",
    roles: ["user", "admin"],
    password: "password123",
  },
  user2: {
    id: "user2",
    email: "bob@example.com",
    email_verified: true,
    name: "Bob Lima",
    given_name: "Bob",
    family_name: "Lima",
    roles: ["user"],
    password: "password123",
  },
};

// Adapter em memória (não use em produção)
const store = new Map();

class MemoryAdapter {
  constructor(name) {
    this.name = name;
  }

  key(id) {
    return `${this.name}:${id}`;
  }

  async upsert(id, payload, expiresIn) {
    const key = this.key(id);
    store.set(key, {
      payload,
      ...(expiresIn ? { expiresAt: Date.now() + expiresIn * 1000 } : {}),
    });
  }

  async find(id) {
    const record = store.get(this.key(id));
    if (!record) return undefined;
    if (record.expiresAt && record.expiresAt < Date.now()) {
      store.delete(this.key(id));
      return undefined;
    }
    return record.payload;
  }

  async findByUserCode(userCode) {
    for (const [, record] of store) {
      if (record.payload?.userCode === userCode) return record.payload;
    }
    return undefined;
  }

  async findByUid(uid) {
    for (const [, record] of store) {
      if (record.payload?.uid === uid) return record.payload;
    }
    return undefined;
  }

  async consume(id) {
    const record = store.get(this.key(id));
    if (record) record.payload.consumed = Math.floor(Date.now() / 1000);
  }

  async destroy(id) {
    store.delete(this.key(id));
  }

  async revokeByGrantId(grantId) {
    for (const [key, record] of store) {
      if (record.payload?.grantId === grantId) store.delete(key);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Clients registrados
// ─────────────────────────────────────────────────────────────────────────────
const clients = [
  {
    // Cliente Angular (SPA – usa PKCE, sem client_secret)
    client_id: "angular-app",
    client_secret: "angular-secret", // ignorado em PKCE, mas obrigatório no schema
    redirect_uris: [
      "http://localhost:4200/callback",
      "http://localhost:4200/silent-renew.html",
    ],
    // post_logout_redirect_uris: ["http://localhost:4200"],
    post_logout_redirect_uris: [
      "http://localhost:4200",
      "http://localhost:4200/",
    ],
    response_types: ["code"],
    grant_types: ["authorization_code", "refresh_token"],
    token_endpoint_auth_method: "none", // SPA pública
    application_type: "web",
    //pular tela de consentimento para este client (first-party)
    trusted: true,
  },
  {
    // Cliente Flutter (mobile/desktop – usa PKCE com redirect scheme customizado)
    client_id: "flutter-app",
    client_secret: "flutter-secret",
    redirect_uris: [
      "com.example.flutterapp://callback",
      "http://localhost:8080/callback", // útil em flutter web ou testes
    ],
    post_logout_redirect_uris: ["com.example.flutterapp://logout"],
    response_types: ["code"],
    grant_types: ["authorization_code", "refresh_token"],
    token_endpoint_auth_method: "none",
    application_type: "native",
    //pular tela de consentimento para este client (first-party)
    trusted: true,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Configuração principal
// ─────────────────────────────────────────────────────────────────────────────
export const oidcConfig = {
  adapter: MemoryAdapter,
  clients,

  // Claims retornados por scope
  claims: {
    openid: ["sub"],
    email: ["email", "email_verified"],
    profile: ["name", "given_name", "family_name"],
    roles: ["roles"],
  },

  // Popula os claims a partir do accountId
  findAccount: async (ctx, id) => {
    const user = users[id];
    if (!user) return undefined;

    return {
      accountId: id,
      async claims(use, scope) {
        const base = { sub: id };

        if (scope.includes("email")) {
          base.email = user.email;
          base.email_verified = user.email_verified;
        }
        if (scope.includes("profile")) {
          base.name = user.name;
          base.given_name = user.given_name;
          base.family_name = user.family_name;
        }
        if (scope.includes("roles")) {
          base.roles = user.roles;
        }

        return base;
      },
    };
  },

  // Scopes suportados
  scopes: ["openid", "email", "profile", "offline_access", "roles"],

  // PKCE obrigatório para clientes públicos
  pkce: {
    required: (ctx, client) => client.tokenEndpointAuthMethod === "none",
  },

  // TTLs (em segundos)
  ttl: {
    AccessToken: 60 * 60, // 1 hora
    IdToken: 60 * 60,
    RefreshToken: 60 * 60 * 24 * 7, // 7 dias
    AuthorizationCode: 60 * 5, // 5 minutos
    Session: 60 * 60 * 24 * 14, // 14 dias
  },

  // Features habilitadas
  features: {
    devInteractions: { enabled: false }, // usamos telas próprias abaixo
    introspection: { enabled: true },
    revocation: { enabled: true },
    rpInitiatedLogout: {
      enabled: true,
      // Desativar confirmação de logout (força redirecionamento imediato para o Angular)
      async logoutSource(ctx, next) {
        // 1. Captura para onde redirecionar o usuário após o logout.
        // Se o Angular mandou 'post_logout_redirect_uri', usamos ela. Caso contrário, vai para o seu fallback.
        const targetRedirectUri =
          ctx.oidc.params.post_logout_redirect_uri || "http://localhost:4200";

        try {
          // 2. Se houver uma sessão ativa no servidor, nós a destruímos manualmente.
          if (ctx.oidc.session) {
            await ctx.oidc.session.destroy();
          }

          // 3. Força o redirecionamento imediato para o Angular.
          // Isso ignora completamente a tela de confirmação e previne o erro de servidor.
          return ctx.redirect(targetRedirectUri);
        } catch (err) {
          // Fallback de segurança caso a destruição da sessão falhe por algum motivo de banco/adapter
          return ctx.redirect(targetRedirectUri);
        }
      },
    },
  },

  // Permite HTTP em localhost (só para desenvolvimento!)
  cookies: {
    keys: ["dev-cookie-secret-change-in-production"],
    short: { secure: false },
    long: { secure: false },
  },

  // Desativa HTTPS obrigatório em dev
  extraClientMetadata: {},

  // Para pular o consent em aplicações first-party
  // Quando não há grant existente, você cria e salva um novo grant programaticamente, adicionando os scopes e claims solicitados —
  // o provider então entende que o consentimento já foi dado e não exibe a tela.
  // async loadExistingGrant(ctx) {
  //   const grantId =
  //     ctx.oidc.result?.consent?.grantId ||
  //     ctx.oidc.session.grantIdFor(ctx.oidc.client.clientId);

  //   if (grantId) {
  //     // Grant já existe: alinha o TTL com o da sessão para evitar
  //     // que o consent reapareça quando o grant expirar antes da sessão
  //     const grant = await ctx.oidc.provider.Grant.find(grantId);
  //     if (ctx.oidc.account && grant.exp < ctx.oidc.session.exp) {
  //       grant.exp = ctx.oidc.session.exp;
  //       await grant.save();
  //     }
  //     return grant;
  //   }

  //   // Sem grant: cria um novo automaticamente (first-party — sem tela de consent)
  //   const grant = new ctx.oidc.provider.Grant({
  //     accountId: ctx.oidc.session.accountId,
  //     clientId: ctx.oidc.client.clientId,
  //   });

  //   grant.addOIDCScope("openid email profile roles offline_access");
  //   await grant.save();
  //   return grant;
  // },

  //   Se quiser aplicar só para clients específicos
  // Uma abordagem comum é estender os metadados do client com um campo trusted e aplicar o bypass apenas nesses clients. No nosso setup isso ficaria assim
  // Em clients[], marque os first-party:

  extraClientMetadata: {
    properties: ["trusted"], // declara o campo no schema
    validator(ctx, key, value, metadata) {
      if (
        key === "trusted" &&
        value !== undefined &&
        typeof value !== "boolean"
      ) {
        throw new Error("trusted deve ser boolean");
      }
    },
  },

  async loadExistingGrant(ctx) {
    const grantId =
      ctx.oidc.result?.consent?.grantId ||
      ctx.oidc.session.grantIdFor(ctx.oidc.client.clientId);

    if (grantId) {
      return ctx.oidc.provider.Grant.find(grantId);
    }

    // Só pula o consent para clients marcados como trusted
    if (ctx.oidc.client.trusted) {
      const grant = new ctx.oidc.provider.Grant({
        accountId: ctx.oidc.session.accountId,
        clientId: ctx.oidc.client.clientId,
      });
      grant.addOIDCScope("openid email profile roles offline_access");
      await grant.save();
      return grant;
    }

    return undefined; // outros clients: exibe consent normal
  },
};
