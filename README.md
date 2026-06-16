# 🔐 OIDC Dev Server

Servidor OpenID Connect local para testar autenticação com Angular e Flutter.
Baseado em [`oidc-provider`](https://github.com/panva/node-oidc-provider) v9 + Express v5.

---

## Pré-requisitos

- Node.js 20+

---

## Instalação e execução

```bash
npm install
npm start
```

O servidor sobe em `http://localhost:3000`.

Acesse `http://localhost:3000` para ver todos os endpoints disponíveis.

---

## Discovery Document

```
http://localhost:3000/.well-known/openid-configuration
```

---

## Usuários de teste

| E-mail               | Senha       | Roles          |
|----------------------|-------------|----------------|
| alice@example.com    | password123 | user, admin    |
| bob@example.com      | password123 | user           |

---

## Clients registrados

### `angular-app`
- **redirect_uri**: `http://localhost:4200/callback`
- **post_logout_redirect_uri**: `http://localhost:4200`
- **auth method**: `none` (PKCE obrigatório)
- **grant types**: `authorization_code`, `refresh_token`

### `flutter-app`
- **redirect_uris**:
  - `com.example.flutterapp://callback` (mobile)
  - `http://localhost:8080/callback` (Flutter Web / testes)
- **auth method**: `none` (PKCE obrigatório)
- **grant types**: `authorization_code`, `refresh_token`

---

## Integração Angular

### 1. Instalar `angular-oauth2-oidc`

```bash
npm install angular-oauth2-oidc
```

### 2. Configurar `AuthConfig`

```typescript
// src/app/auth/auth.config.ts
import { AuthConfig } from 'angular-oauth2-oidc';

export const authConfig: AuthConfig = {
  issuer: 'http://localhost:3000',
  redirectUri: 'http://localhost:4200/callback',
  clientId: 'angular-app',
  responseType: 'code',
  scope: 'openid email profile roles offline_access',
  useSilentRefresh: false,

  // PKCE (obrigatório para clientes públicos)
  requireHttps: false, // só em dev!
};
```

### 3. `app.config.ts`

```typescript
import { provideHttpClient } from '@angular/common/http';
import { OAuthModule } from 'angular-oauth2-oidc';
import { importProvidersFrom } from '@angular/core';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(),
    importProvidersFrom(OAuthModule.forRoot()),
  ],
};
```

### 4. Inicializar no `AppComponent`

```typescript
import { OAuthService } from 'angular-oauth2-oidc';
import { authConfig } from './auth/auth.config';

@Component({ ... })
export class AppComponent {
  constructor(private oauthService: OAuthService) {
    this.oauthService.configure(authConfig);
    this.oauthService.loadDiscoveryDocumentAndTryLogin();
  }

  login() {
    this.oauthService.initCodeFlow();
  }

  logout() {
    this.oauthService.logOut();
  }

  get isLoggedIn() {
    return this.oauthService.hasValidIdToken();
  }

  get claims() {
    return this.oauthService.getIdentityClaims();
  }
}
```

---

## Integração Flutter

### 1. Adicionar dependência (`pubspec.yaml`)

```yaml
dependencies:
  flutter_appauth: ^8.0.0
  # ou: openid_client, jose, etc.
```

### 2. Configurar Android (`android/app/build.gradle`)

```gradle
android {
  defaultConfig {
    manifestPlaceholders += [
      'appAuthRedirectScheme': 'com.example.flutterapp'
    ]
  }
}
```

### 3. Código de autenticação

```dart
import 'package:flutter_appauth/flutter_appauth.dart';

const _appAuth = FlutterAppAuth();

const _clientId = 'flutter-app';
const _issuer = 'http://10.0.2.2:3000'; // emulador Android
// iOS simulator: use 'http://localhost:3000'
const _redirectUri = 'com.example.flutterapp://callback';
const _scopes = ['openid', 'email', 'profile', 'roles', 'offline_access'];

Future<void> login() async {
  final result = await _appAuth.authorizeAndExchangeCode(
    AuthorizationTokenRequest(
      _clientId,
      _redirectUri,
      issuer: _issuer,
      scopes: _scopes,
      // PKCE é ativado automaticamente pelo flutter_appauth
    ),
  );

  print('Access Token: ${result?.accessToken}');
  print('ID Token: ${result?.idToken}');
  print('Refresh Token: ${result?.refreshToken}');
}

Future<void> refresh(String refreshToken) async {
  final result = await _appAuth.token(
    TokenRequest(
      _clientId,
      _redirectUri,
      issuer: _issuer,
      refreshToken: refreshToken,
      scopes: _scopes,
    ),
  );

  print('Novo Access Token: ${result?.accessToken}');
}
```

> **Emulador Android**: use `http://10.0.2.2:3000` no lugar de `localhost`.
> **Dispositivo físico**: use o IP da sua máquina na rede local (ex: `http://192.168.1.x:3000`).

---

## Customização

### Adicionar usuários (`src/oidc.config.js`)

```js
export const users = {
  user3: {
    id: 'user3',
    email: 'carol@example.com',
    email_verified: true,
    name: 'Carol Ferreira',
    given_name: 'Carol',
    family_name: 'Ferreira',
    roles: ['user'],
    password: 'outrasenha',
  },
};
```

### Adicionar client

```js
const clients = [
  // ...existentes
  {
    client_id: 'meu-app',
    client_secret: 'qualquer-valor',
    redirect_uris: ['http://localhost:5173/callback'],
    post_logout_redirect_uris: ['http://localhost:5173'],
    response_types: ['code'],
    grant_types: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
  },
];
```

---

## Notas

- **Apenas para desenvolvimento local.** Dados em memória: reiniciar o servidor apaga sessões e tokens.
- Para simular um ambiente mais próximo de produção, considere [Keycloak via Docker](https://www.keycloak.org/getting-started/getting-started-docker).
