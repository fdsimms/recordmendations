/** Where the web app lives: invite links and email links point here. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://frankiesimms.com/recordmendations/').replace(/\/?$/, '/');

export const inviteLink = (code: string) => `${WEB_URL}join/${code}`;
