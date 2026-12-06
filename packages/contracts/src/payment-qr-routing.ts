type QrMapping = {sportKeys:readonly string[];generalDefault:boolean};

export function matchingPaymentQrs<T extends QrMapping>(profiles:readonly T[],sports:readonly string[]):T[]{
 const mapped=sports.length?profiles.filter(profile=>sports.every(sport=>profile.sportKeys.includes(sport))):[];
 return mapped.length?mapped:profiles.filter(profile=>profile.generalDefault);
}
