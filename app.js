const TelegramBot = require('node-telegram-bot-api');

const token = '8725324792:AAGx8Fz9tkkl8GLp-1UPi53ZwIdFjQ4sbdk';

const bot = new TelegramBot(token, { polling: true });

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, 'Привет, октагон!');
});

bot.onText(/\/help/, (msg) => {
    const chatId = msg.chat.id;
    const helpText = `Список команд:\n` +
                     `/site - отправляет ссылку на сайт Октагона\n` +
                     `/creator - отправляет информацию о создателе бота`;
    
    bot.sendMessage(chatId, helpText);
});

bot.onText(/\/site/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, 'Сайт Октагона: https://octagon-students.ru/');
});

bot.onText(/\/creator/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, 'Создатель бота: Колесников Александр Сергеевич');
});