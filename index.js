const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const { sequelize, User, FAQ, Ticket, TicketMessage } = require('./database');
const Fuse = require('fuse.js');

const TOKEN = '8725324792:AAGx8Fz9tkkl8GLp-1UPi53ZwIdFjQ4sbdk';
const bot = new TelegramBot(TOKEN, { polling: true });

const app = express();

const userStates = new Map();
//lkz jgtxfnjr
const fuseOptions = {
  keys: ['question', 'answer'],
  threshold: 0.3,
  ignoreLocation: true,
  includeScore: true
};

let fuseIndex = null;
let faqList = [];

async function loadFAQ() {
  faqList = await FAQ.findAll({ raw: true });
  fuseIndex = new Fuse(faqList, fuseOptions);
}
loadFAQ();

async function initDB() {
  await sequelize.authenticate();
  await sequelize.sync({ alter: true });
  console.log('Database connected & synced');}

async function getOrCreateUser(msg) {
  const [user, created] = await User.findOrCreate({
    where: { telegram_id: msg.from.id },
    defaults: {
      telegram_id: msg.from.id,
      username: msg.from.username,
      first_name: msg.from.first_name,
      last_name: msg.from.last_name
    }
  });
  return user;
}

function buildPaginatedKeyboard(items, page, pageSize, callbackPrefix, hasBack = true, backData = 'back_to_faq') {
  const start = page * pageSize;
  const end = start + pageSize;
  const pageItems = items.slice(start, end);
  
  const keyboard = [];
  pageItems.forEach(item => {
    keyboard.push([{ text: item.label, callback_data: `${callbackPrefix}_${item.id}` }]);
  });
  
  const navRow = [];
  if (page > 0) {
    navRow.push({ text: 'Назад', callback_data: `${callbackPrefix}_page_${page - 1}` });
  }
  if (end < items.length) {
    navRow.push({ text: 'Вперед', callback_data: `${callbackPrefix}_page_${page + 1}` });
  }
  if (navRow.length) keyboard.push(navRow);
  
  if (hasBack) {
    keyboard.push([{ text: 'Назад', callback_data: backData }]);
  }
  keyboard.push([{ text: 'Главное меню', callback_data: 'main_menu' }]);
  
  return { reply_markup: { inline_keyboard: keyboard } };
}

async function showMainMenu(chatId, user) {
  const isAdmin = user.role === 1;
  const keyboard = {
    reply_markup: {
      keyboard: [
        ['FAQ'],
        ['Обратная связь']
      ],
      resize_keyboard: true,
      one_time_keyboard: false
    }
  };
  
  if (isAdmin) {
    keyboard.reply_markup.keyboard.push(['Посмотреть заявки']);
  }
  
  await bot.sendMessage(chatId, 'Главное меню:', keyboard);
  userStates.delete(chatId);
}

async function showFAQMenu(chatId) {
  const keyboard = {
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Поиск по ключевому слову', callback_data: 'faq_search' }],
        [{ text: 'Поиск по разделам', callback_data: 'faq_sections' }],
        [{ text: 'Главное меню', callback_data: 'main_menu' }]
      ]
    }
  };
  await bot.sendMessage(chatId, 'Выберите способ поиска:', keyboard);
}

async function showSections(chatId, page = 0) {
  const sections = await FAQ.findAll({
    attributes: ['section'],
    group: ['section']
  });
  
  const items = sections.map(s => ({ id: s.section, label: s.section }));
  const keyboard = buildPaginatedKeyboard(items, page, 5, 'section', true, 'faq_back');
  await bot.sendMessage(chatId, 'Выберите раздел:', keyboard);
}

async function showQuestionsBySection(chatId, section, page = 0) {
  const questions = await FAQ.findAll({
    where: { section },
    attributes: ['id', 'question']
  });
  
  const items = questions.map(q => ({ id: q.id, label: q.question.substring(0, 32) }));
  const keyboard = buildPaginatedKeyboard(items, page, 5, 'question', true, 'faq_sections');
  keyboard.reply_markup.inline_keyboard.push([{ text: 'К разделам', callback_data: 'faq_sections' }]);
  
  await bot.sendMessage(chatId, `Раздел: ${section}`, keyboard);
  userStates.set(chatId, { currentSection: section }); // Tекущий раздел
}

async function showAnswer(chatId, questionId) {
  const faq = await FAQ.findByPk(questionId);
  if (faq) {
    await bot.sendMessage(chatId, `*${faq.question}*\n\n*Ответ:* ${faq.answer}`, { parse_mode: 'Markdown' });
    setTimeout(() => showFAQMenu(chatId), 2000);
  }
}

async function fuzzySearchFAQ(chatId, keyword) {
  if (!fuseIndex) return [];
  const results = fuseIndex.search(keyword);
  return results.slice(0, 10).map(r => r.item);
}

async function createNewTicket(userId, firstMessage, fileId = null, fileType = null) {
  const ticket = await Ticket.create({
    user_id: userId,
    status: 'open',
    first_message: firstMessage?.substring(0, 255)
  });
  
  await TicketMessage.create({
    ticket_id: ticket.id,
    is_from_user: true,
    message_text: firstMessage,
    file_id: fileId,
    file_type: fileType
  });
  
  return ticket;
}

async function addMessageToActiveTicket(userId, messageText, fileId = null, fileType = null) {
  let ticket = await Ticket.findOne({
    where: { user_id: userId, status: 'open' },
    order: [['createdAt', 'DESC']]
  });
  
  if (!ticket) {
    ticket = await createNewTicket(userId, messageText, fileId, fileType);
  } else {
    await TicketMessage.create({
      ticket_id: ticket.id,
      is_from_user: true,
      message_text: messageText,
      file_id: fileId,
      file_type: fileType
    });
  }
  
  return ticket;
}

async function notifyAdminsNewTicket() {
  const admins = await User.findAll({ where: { role: 1 } });
  for (const admin of admins) {
    await bot.sendMessage(admin.telegram_id, '*Поступила новая заявка!*', { parse_mode: 'Markdown' });
  }
}

async function showTicketsList(chatId, page = 0) {
  const tickets = await Ticket.findAll({
    where: { status: 'open' },
    order: [['createdAt', 'DESC']],
    include: [{ model: TicketMessage, as: 'messages', limit: 1, order: [['createdAt', 'ASC']] }]
  });
  
  const items = tickets.map(t => {
    const firstMsg = t.messages[0]?.message_text || 'Без текста';
    const shortMsg = firstMsg.length > 32 ? firstMsg.substring(0, 32) + '…' : firstMsg;
    return { id: t.id, label: `${t.id} - ${shortMsg}` };
  });
  
  if (items.length === 0) {
    await bot.sendMessage(chatId, 'Нет открытых заявок.');
    setTimeout(async () => {
      const user = await getOrCreateUser({ from: { id: chatId } });
      await showMainMenu(chatId, user);}, 2000);
    return;
  }
  
  const keyboard = buildPaginatedKeyboard(items, page, 5, 'ticket', true, 'admin_back');
  await bot.sendMessage(chatId, 'Список заявок (выберите ID):', keyboard);
}

async function handleFeedbackMessage(chatId, userId, text, fileId = null, fileType = null) {
  const today = new Date().toDateString();
  const lastMessageKey = `last_feedback_${userId}`;
  const lastDate = userStates.get(lastMessageKey);
  
  const ticket = await addMessageToActiveTicket(userId, text, fileId, fileType);
  
  if (!lastDate || lastDate !== today) {
    userStates.set(lastMessageKey, today);
    await bot.sendMessage(chatId, '*Заявка получена!* Вы можете писать дополнительные сообщения - они будут прикреплены к заявке.', { parse_mode: 'Markdown' });
    await notifyAdminsNewTicket();
  } else {
    await bot.sendMessage(chatId, 'Сообщение прикреплено к вашей заявке.');
  }
}

// Обработчик callback-запросов
bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;
  const user = await getOrCreateUser({ from: { id: chatId } });
  
  await bot.answerCallbackQuery(query.id);
  
  // Отмена операции
  if (data === 'cancel') {
    userStates.delete(chatId);
    await bot.sendMessage(chatId, 'Операция отменена.');
    await showMainMenu(chatId, user);
    return;
  }
  

  if (data === 'main_menu') {
    await showMainMenu(chatId, user);
  } else if (data === 'faq_back') {
    await showFAQMenu(chatId);
  } else if (data === 'faq_sections') {
    await showSections(chatId);
  } else if (data === 'faq_search') {
    userStates.set(chatId, { action: 'waiting_faq_search' });
    await bot.sendMessage(chatId, 'Введите ключевое слово для поиска:', {
      reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'cancel' }]] }
    });
  } else if (data === 'admin_back') {
    await showMainMenu(chatId, user);
  }

  // Пагинация разделов
  else if (data.startsWith('section_page_')) {
    const page = parseInt(data.split('_')[2]);
    await showSections(chatId, page);
  }
  // Выбор раздела
  else if (data.startsWith('section_')) {
    const section = data.replace('section_', '');
    await showQuestionsBySection(chatId, section);
  }
  // Пагинация вопросов
  else if (data.startsWith('question_page_')) {
    const page = parseInt(data.split('_')[2]);
    const lastState = userStates.get(chatId);
    if (lastState && lastState.currentSection) {
      await showQuestionsBySection(chatId, lastState.currentSection, page);
    }
  }
  // Выбор вопроса
  else if (data.startsWith('question_')) {
    const questionId = parseInt(data.replace('question_', ''));
    await showAnswer(chatId, questionId);
  }
  // Пагинация заявок
  else if (data.startsWith('ticket_page_')) {
    const page = parseInt(data.split('_')[2]);
    await showTicketsList(chatId, page);
  }
  // Выбор заявки для ответа админом
  else if (data.startsWith('ticket_')) {
    const ticketId = parseInt(data.replace('ticket_', ''));
    userStates.set(chatId, { action: 'replying_to_ticket', ticketId });
    await bot.sendMessage(chatId, `Вы работаете с заявкой #${ticketId}\nВведите сообщение или отправьте файл для пользователя:`, {
      reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'cancel' }]] }
    });
  }
});

// Обработка текстовых сообщений
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  const user = await getOrCreateUser(msg);
  const state = userStates.get(chatId);
  
  if (text === '/start') {
    await showMainMenu(chatId, user);
    return;
  }
  
  if (text === 'FAQ') {
    await showFAQMenu(chatId);
    return;
  }
  
  if (text === 'Обратная связь') {
    userStates.set(chatId, { action: 'feedback_mode' });
    await bot.sendMessage(chatId, 'Напишите ваше сообщение или отправьте файл. Нажмите "Отмена" для выхода.', {
      reply_markup: { inline_keyboard: [[{ text: 'Отмена', callback_data: 'cancel' }]] }
    });
    return;
  }
  
  if (text === 'Посмотреть заявки' && user.role === 1) {
    await showTicketsList(chatId);
    return;
  }
  
  // Режим поиска по FAQ
  if (state && state.action === 'waiting_faq_search') {
    const results = await fuzzySearchFAQ(chatId, text);
    if (results.length === 0) {
      await bot.sendMessage(chatId, 'Ничего не найдено. Попробуйте другое ключевое слово.', {
        reply_markup: { inline_keyboard: [[{ text: 'Назад', callback_data: 'faq_back' }], [{ text: 'Главное меню', callback_data: 'main_menu' }]] }
      });
    } else {
      let response = '*Результаты поиска:*\n\n';
      for (const faq of results) {
        response += `*${faq.question}*\n ${faq.answer}\n\n`;
      }
      await bot.sendMessage(chatId, response, { parse_mode: 'Markdown' });
      setTimeout(() => showFAQMenu(chatId), 3000);
    }
    userStates.delete(chatId);
    return;
  }
  
  // Режим обратной связи
  if (state && state.action === 'feedback_mode') {
    await handleFeedbackMessage(chatId, msg.from.id, text);
    await showMainMenu(chatId, user);
    return;
  }
  
  // Режим ответа админа на заявку
  if (state && state.action === 'replying_to_ticket' && user.role === 1) {
    const ticket = await Ticket.findByPk(state.ticketId, { include: [{ model: TicketMessage, as: 'messages' }] });
    if (ticket && ticket.status === 'open') {
      // Отправляем пользователю
      await bot.sendMessage(ticket.user_id, `*Ответ от администратора:*\n${text}`, { parse_mode: 'Markdown' });
      
      // Cообщение от админа
      await TicketMessage.create({
        ticket_id: ticket.id,
        is_from_user: false,
        message_text: text
      });
      
      await bot.sendMessage(chatId, 'Ответ отправлен пользователю.');
    } else {
      await bot.sendMessage(chatId, 'Заявка уже закрыта.');
    }
    userStates.delete(chatId);
    await showMainMenu(chatId, user);
    return;
  }
  
  if (!state && text && !text.startsWith('/')) {
    await showMainMenu(chatId, user);
  }
});

// Обработка файлов
bot.on('photo', async (msg) => {
  const chatId = msg.chat.id;
  const user = await getOrCreateUser(msg);
  const state = userStates.get(chatId);
  const fileId = msg.photo[msg.photo.length - 1].file_id;
  
  if (state && state.action === 'feedback_mode') {
    await handleFeedbackMessage(chatId, msg.from.id, '[Фото]', fileId, 'photo');
    await showMainMenu(chatId, user);
  } else if (state && state.action === 'replying_to_ticket' && user.role === 1) {
    const ticket = await Ticket.findByPk(state.ticketId);
    if (ticket && ticket.status === 'open') {
      await bot.sendPhoto(ticket.user_id, fileId, { caption: '*Ответ от администратора (фото)*', parse_mode: 'Markdown' });
      await TicketMessage.create({ ticket_id: ticket.id, is_from_user: false, file_id: fileId, file_type: 'photo' });
      await bot.sendMessage(chatId, 'Фото отправлено.');
      userStates.delete(chatId);
      await showMainMenu(chatId, user);
    }
  } else {
    await showMainMenu(chatId, user);
  }
});

bot.on('document', async (msg) => {
  const chatId = msg.chat.id;
  const user = await getOrCreateUser(msg);
  const state = userStates.get(chatId);
  const fileId = msg.document.file_id;
  
  if (state && state.action === 'feedback_mode') {
    await handleFeedbackMessage(chatId, msg.from.id, `[Документ: ${msg.document.file_name}]`, fileId, 'document');
    await showMainMenu(chatId, user);
  } else if (state && state.action === 'replying_to_ticket' && user.role === 1) {
    const ticket = await Ticket.findByPk(state.ticketId);
    if (ticket && ticket.status === 'open') {
      await bot.sendDocument(ticket.user_id, fileId, { caption: '*Ответ от администратора*', parse_mode: 'Markdown' });
      await TicketMessage.create({ ticket_id: ticket.id, is_from_user: false, file_id: fileId, file_type: 'document' });
      await bot.sendMessage(chatId, 'Документ отправлен.');
      userStates.delete(chatId);
      await showMainMenu(chatId, user);
    }
  } else {
    await showMainMenu(chatId, user);
  }
});