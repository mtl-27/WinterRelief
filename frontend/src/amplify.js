import { Amplify } from 'aws-amplify'

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: 'ap-south-1_kSIWZEQGz',
      userPoolClientId: '2jmjh90p81b0jufmsg44lu3ho9',
      loginWith: {
        email: true,
        oauth: {
          domain: 'winterrelief-login-mitali.auth.ap-south-1.amazoncognito.com',
          scopes: ['openid', 'email', 'profile'],
          redirectSignIn: ['http://localhost:5173/', 'https://winterrelief.amplify.app/'],
          redirectSignOut: ['http://localhost:5173/', 'https://winterrelief.amplify.app/'],
          responseType: 'code',
        },
      },
    },
  },
})
