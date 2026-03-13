const TelegramBot = require('node-telegram-bot-api');

const token = '8725324792:AAGx8Fz9tkkl8GLp-1UPi53ZwIdFjQ4sbdk';

const bot = new TelegramBot(token, { polling: true });

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, 'Привет, октагон!');
});