const TelegramBot = require('node-telegram-bot-api');
const mysql = require("mysql2");

const token = '8725324792:AAGx8Fz9tkkl8GLp-1UPi53ZwIdFjQ4sbdk';

const bot = new TelegramBot(token, { polling: true });
// 1 - старт
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, 'Привет, октагон!');
});

// 2 - хелп
bot.onText(/\/help/, (msg) => {
    const chatId = msg.chat.id;
    const helpText = `Список команд:\n` +
                     `/site - отправляет ссылку на сайт Октагона\n` +
                     `/creator - отправляет информацию о создателе бота\n` +
                     `/randomItem - получить случайную запись\n` +
                     `/deleteItem id - удалить запись по id\n` +
                     `/getItemByID id - получить запись по id\n` +
                     `!qr ссылка - получить qr-код\n` +
                     `!webscr ссылка - получить скриншот сайта`;
    
    bot.sendMessage(chatId, helpText);
});

// 3 - ссылка
bot.onText(/\/site/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, 'Сайт Октагона: https://octagon-students.ru/');
});

// 4 - фио
bot.onText(/\/creator/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, 'Создатель бота: Колесников Александр Сергеевич');
});

// 5 - рандомный предмет
bot.onText(/\/randomItem/, (msg) => {
    const chatId = msg.chat.id;

    const conn = mysql.createConnection({
        host: "localhost",
        user: "root",
        database: "ChatBotTests",
        password: ""
        }).promise();
    
        conn.query("SELECT id, name, `desc` FROM items ORDER BY RAND() LIMIT 1")
        .then(([rows, fields]) => {
            
            if (rows.length > 0) {
                const item = rows[0];

                const response = `(${item.id}) - ${item.name}: ${item.desc}`;

                bot.sendMessage(chatId, response);
            } else {
                bot.sendMessage(chatId, 'Таблица пуста');
            }
        })
        .catch(err => {
            console.log(err.message);
            bot.sendMessage(chatId, 'Ошибка при получении предмета');
        });
    
        conn.end();
});

// 6 - удалить предмет
bot.onText(/\/deleteItem(\s+\d+)?/, (msg, match) => {
    const chatId = msg.chat.id;
    
    if (!match[1]) {
        bot.sendMessage(chatId, 'Ошибка');
        return;
    }
    
    const itemId = parseInt(match[1].trim());
    
    if (isNaN(itemId)) {
        bot.sendMessage(chatId, 'Ошибка');
        return;
    }
    
    const conn = mysql.createConnection({
        host: "localhost",
        user: "root",
        database: "ChatBotTests",
        password: ""
    }).promise();
    
    conn.query("SELECT name FROM items WHERE id = ?", [itemId])
        .then(([result]) => {
            if (result.length === 0) {
                bot.sendMessage(chatId, 'Ошибка');
                return conn.end();
            }
            
            const itemName = result[0].name;
            
            return conn.query("DELETE FROM items WHERE id = ?", [itemId])
                .then(() => {
                    bot.sendMessage(chatId, `Удачно`);
                    return conn.end();
                });
        })
        .catch(err => {
            console.log(err.message);
            bot.sendMessage(chatId, 'Ошибка');
            conn.end();
        });
});

// 7 - получить предмет
bot.onText(/\/getItemByID(\s+\d+)?/, (msg, match) => {
    const chatId = msg.chat.id;
    
    if (!match[1]) {
        bot.sendMessage(chatId, 'Ошибка');
        return;
    }
    
    const itemId = parseInt(match[1].trim());
    
    if (isNaN(itemId)) {
        bot.sendMessage(chatId, 'Ошибка');
        return;
    }
    
    const conn = mysql.createConnection({
        host: "localhost",
        user: "root",
        database: "ChatBotTests",
        password: ""
    }).promise();
    
    conn.query("SELECT id, name, `desc` FROM items WHERE id = ?", [itemId])
        .then(([rows, fields]) => {
            
            if (rows.length > 0) {
                const item = rows[0];

                const response = `(${item.id}) - ${item.name}: ${item.desc}`;

                bot.sendMessage(chatId, response);
            } else {
                bot.sendMessage(chatId, 'Предмет не найден');
            }
        })
        .catch(err => {
            console.log(err.message);
            bot.sendMessage(chatId, 'Ошибка при получении предмета');
        });
});

// 8 - qr

bot.onText(/^\!qr/, function(msg) {
  console.log(msg);

  var data = msg.text.substring(3).trim();

  var imageqr = "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=" + data;
  
bot.sendMessage(msg.chat.id, "[✏️](" + imageqr + ")Qr-код сайта: " + data,{parse_mode : "Markdown"});
});

// 9 - скрин

bot.onText(/^\!webscr/, function(msg) {

  console.log(msg);

  var url = msg.text.substring(8).trim();

  if (!url) {
    bot.sendMessage(msg.chat.id, "Введите текст", {parse_mode: "Markdown"});
    return;
  }

  var image = "https://api.letsvalidate.com/v1/thumbs/?url=" + url + "&width=1280&height=720";

bot.sendMessage(msg.chat.id, "[📷](" + image + ") Скриншот сайта: " + url,{parse_mode : "Markdown"});
});