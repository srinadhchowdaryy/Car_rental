import { money } from './http.js';

export function calculateProfit({ rentalIncome = 0, driverIncome = 0, lateFees = 0, damageFees = 0, expenses = 0 }) {
  const income = money(Number(rentalIncome) + Number(driverIncome) + Number(lateFees) + Number(damageFees));
  const expenseTotal = money(expenses);
  return { income, expenses: expenseTotal, netProfit: money(income - expenseTotal) };
}