// Скрытие email при публичном выводе: ivan.petrov@mail.ru → iv***@mail.ru
function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return 'Покупатель';
  const [local, domain] = email.split('@');
  const visible = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
  return `${visible}***@${domain}`;
}

module.exports = { maskEmail };
