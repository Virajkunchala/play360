// Round each proportional rental charge once to the nearest paise.
export function rentalCharge(hourlyMinor:number,minutes:number,quantity:number){
 const total=(BigInt(hourlyMinor)*BigInt(minutes)*BigInt(quantity)+30n)/60n;
 if(total>BigInt(Number.MAX_SAFE_INTEGER))throw new RangeError('RENTAL_AMOUNT_TOO_LARGE');
 return Number(total);
}
