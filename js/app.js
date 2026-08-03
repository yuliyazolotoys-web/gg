/**
 * app.js — основная логика таймера обратного отсчёта
 * Обёрнут в IIFE для изоляции от глобальной области видимости.
 */
(function () {
  'use strict';

  /* ---- Ссылки на данные из data.js ---- */
  var Data = window.EventTimerData;

  /* ---- Состояние приложения ---- */
  var state = {
    eventName: '',
    eventDate: null,       // объект Date (полночь выбранного дня)
    presetId: '',          // 'birthday' | 'vacation' | 'newyear' | 'custom'
    timerInterval: null    // id интервала для очистки
  };

  /* ---- Элементы DOM ---- */
  var elements = {};

  /**
   * Находим все нужные элементы на странице один раз при загрузке
   */
  function cacheElements() {
    elements = {
      detailsForm: document.getElementById('event-details-form'),
      customNameField: document.getElementById('custom-name-field'),
      eventDateField: document.getElementById('event-date-field'),
      eventDateLabel: document.getElementById('event-date-label'),
      customName: document.getElementById('custom-name'),
      eventDateInput: document.getElementById('event-date-input'),
      applyBtn: document.getElementById('apply-event-btn'),
      eventName: document.getElementById('event-name'),
      eventDate: document.getElementById('event-date'),
      countdown: document.getElementById('countdown'),
      countdownPast: document.getElementById('countdown-past'),
      days: document.getElementById('days'),
      hours: document.getElementById('hours'),
      minutes: document.getElementById('minutes'),
      seconds: document.getElementById('seconds'),
      factOfDay: document.getElementById('fact-of-day'),
      quoteOfDay: document.getElementById('quote-of-day'),
      imageOfDay: document.getElementById('image-of-day'),
      confirmModal: document.getElementById('confirm-modal'),
      modalText: document.getElementById('modal-text'),
      modalCancel: document.getElementById('modal-cancel'),
      modalConfirm: document.getElementById('modal-confirm'),
      presetInputs: document.querySelectorAll('input[name="event-preset"]')
    };
  }

  /**
   * Получить номер дня в году (1–366) для «дня дня»
   * Один и тот же факт/цитата/картинка показываются весь день
   */
  function getDayOfYear(date) {
    var start = new Date(date.getFullYear(), 0, 0);
    var diff = date - start;
    var oneDay = 1000 * 60 * 60 * 24;
    return Math.floor(diff / oneDay);
  }

  /**
   * Выбрать элемент из массива по номеру дня в году
   */
  function pickByDay(array) {
    var dayIndex = getDayOfYear(new Date()) % array.length;
    return array[dayIndex];
  }

  /**
   * Заполнить блоки «Факт дня», «Фраза дня» и «Картинка дня»
   */
  function renderDailyBlocks() {
    /* Факт дня */
    elements.factOfDay.textContent = pickByDay(Data.FACTS);

    /* Фраза дня */
    elements.quoteOfDay.textContent = pickByDay(Data.QUOTES);

    /* Картинка дня — CSS-сцена с emoji (работает offline) */
    var scene = pickByDay(Data.IMAGE_SCENES);
    elements.imageOfDay.className = 'image-of-day image-of-day--theme-' + scene.theme;
    elements.imageOfDay.innerHTML =
      '<div class="image-of-day__scene">' +
        '<span class="image-of-day__emoji">' + scene.emoji + '</span>' +
        '<p class="image-of-day__caption">' + scene.caption + '</p>' +
      '</div>';
  }

  /**
   * Разобрать строку даты из input[type=date] (формат YYYY-MM-DD)
   */
  function parseInputDate(dateStr) {
    var parts = dateStr.split('-');
    return new Date(
      parseInt(parts[0], 10),
      parseInt(parts[1], 10) - 1,
      parseInt(parts[2], 10)
    );
  }

  /**
   * Ближайшее повторение даты (день рождения, каникулы):
   * если в этом году дата уже прошла — берём следующий год
   */
  function getNextOccurrence(pickedDate) {
    var now = stripTime(new Date());
    var month = pickedDate.getMonth();
    var day = pickedDate.getDate();
    var thisYear = new Date(now.getFullYear(), month, day);

    if (thisYear <= now) {
      return new Date(now.getFullYear() + 1, month, day);
    }
    return thisYear;
  }

  /**
   * Вычислить дату для «Нового года» (фиксированно 1 января)
   */
  function getNewYearDate() {
    var now = new Date();
    var year = now.getFullYear();
    var newYear = new Date(year, 0, 1);

    if (newYear <= stripTime(now)) {
      newYear = new Date(year + 1, 0, 1);
    }
    return newYear;
  }

  /**
   * Обнулить время у даты (оставить только год-месяц-день)
   */
  function stripTime(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  /**
   * Форматировать дату для отображения на русском
   */
  function formatDate(date) {
    var options = {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'long'
    };
    return date.toLocaleDateString('ru-RU', options);
  }

  /**
   * Добавить ведущий ноль для двузначного отображения
   */
  function pad(num) {
    return num < 10 ? '0' + num : String(num);
  }

  /**
   * Получить выбранный пресет из radio-кнопок
   */
  function getSelectedPreset() {
    var selected = document.querySelector('input[name="event-preset"]:checked');
    return selected ? selected.value : null;
  }

  /**
   * Подписи для поля даты у разных пресетов
   */
  var DATE_LABELS = {
    birthday: 'Дата дня рождения',
    vacation: 'Дата начала каникул',
    custom: 'Дата события'
  };

  /**
   * Показать нужные поля формы в зависимости от выбранного события
   */
  function updateDetailsForm(presetId) {
    var needsDate = presetId === 'birthday' || presetId === 'vacation' || presetId === 'custom';
    var needsName = presetId === 'custom';
    var showForm = needsDate || needsName;

    elements.detailsForm.hidden = !showForm;
    elements.customNameField.hidden = !needsName;
    elements.eventDateField.hidden = !needsDate;

    if (needsDate && DATE_LABELS[presetId]) {
      elements.eventDateLabel.textContent = DATE_LABELS[presetId];
    }
  }

  /**
   * Собрать данные о новом событии из формы
   * @returns {{ name: string, date: Date, presetId: string } | null}
   */
  function collectEventData() {
    var presetId = getSelectedPreset();

    if (!presetId) {
      alert('Пожалуйста, выберите событие.');
      return null;
    }

    if (presetId === 'custom') {
      var name = elements.customName.value.trim();
      var customDateStr = elements.eventDateInput.value;

      if (!name) {
        alert('Введите название события.');
        return null;
      }
      if (!customDateStr) {
        alert('Выберите дату события.');
        return null;
      }

      return {
        name: name,
        date: parseInputDate(customDateStr),
        presetId: 'custom',
        inputDate: customDateStr
      };
    }

    if (presetId === 'birthday' || presetId === 'vacation') {
      var preset = Data.PRESET_EVENTS[presetId];
      var dateStr = elements.eventDateInput.value;

      if (!dateStr) {
        alert('Выберите дату события.');
        return null;
      }

      var pickedDate = parseInputDate(dateStr);

      return {
        name: preset.name,
        date: getNextOccurrence(pickedDate),
        presetId: presetId,
        inputDate: dateStr
      };
    }

    if (presetId === 'newyear') {
      var newYearPreset = Data.PRESET_EVENTS.newyear;

      return {
        name: newYearPreset.name,
        date: getNewYearDate(),
        presetId: 'newyear',
        inputDate: ''
      };
    }

    return null;
  }

  /**
   * Сохранить событие в localStorage
   */
  function saveToStorage() {
    var data = {
      eventName: state.eventName,
      eventDate: state.eventDate.toISOString(),
      presetId: state.presetId,
      customName: elements.customName.value,
      inputDate: elements.eventDateInput.value
    };
    try {
      localStorage.setItem(Data.STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      /* localStorage может быть недоступен — просто игнорируем */
    }
  }

  /**
   * Загрузить событие из localStorage
   */
  function loadFromStorage() {
    try {
      var raw = localStorage.getItem(Data.STORAGE_KEY);
      if (!raw) return false;

      var data = JSON.parse(raw);
      state.eventName = data.eventName;
      state.eventDate = new Date(data.eventDate);
      state.presetId = data.presetId;

      /* Восстановить выбор в интерфейсе */
      var presetInput = document.querySelector(
        'input[name="event-preset"][value="' + data.presetId + '"]'
      );
      if (presetInput) {
        presetInput.checked = true;
      }

      updateDetailsForm(data.presetId);

      if (data.presetId === 'custom') {
        elements.customName.value = data.customName || '';
      }

      /* Восстановить дату в поле ввода (для пресетов и своего события) */
      if (data.inputDate) {
        elements.eventDateInput.value = data.inputDate;
      } else if (data.customDate) {
        /* Совместимость со старым сохранением */
        elements.eventDateInput.value = data.customDate;
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Применить событие к состоянию и интерфейсу
   */
  function applyEvent(name, date, presetId) {
    state.eventName = name;
    state.eventDate = stripTime(date);
    state.presetId = presetId;

    elements.eventName.textContent = name;
    elements.eventDate.textContent = formatDate(state.eventDate);

    saveToStorage();
    updateCountdown();
    startTimer();
  }

  /**
   * Обновить отображение таймера
   */
  function updateCountdown() {
    if (!state.eventDate) return;

    var now = new Date();
    var target = state.eventDate;
    var diff = target - now;

    /* Событие уже наступило (дата в прошлом или сегодня после полуночи целевого дня) */
    if (diff <= 0) {
      elements.countdownPast.hidden = false;
      elements.countdown.classList.add('countdown--hidden');
      stopTimer();
      return;
    }

    elements.countdownPast.hidden = true;
    elements.countdown.classList.remove('countdown--hidden');

    var totalSeconds = Math.floor(diff / 1000);
    var days = Math.floor(totalSeconds / 86400);
    var hours = Math.floor((totalSeconds % 86400) / 3600);
    var minutes = Math.floor((totalSeconds % 3600) / 60);
    var seconds = totalSeconds % 60;

    elements.days.textContent = pad(days);
    elements.hours.textContent = pad(hours);
    elements.minutes.textContent = pad(minutes);

    /* Анимация «тика» для секунд */
    elements.seconds.textContent = pad(seconds);
    elements.seconds.classList.add('tick');
    setTimeout(function () {
      elements.seconds.classList.remove('tick');
    }, 150);
  }

  /**
   * Запустить интервал обновления таймера (каждую секунду)
   */
  function startTimer() {
    stopTimer();
    state.timerInterval = setInterval(updateCountdown, 1000);
  }

  /**
   * Остановить интервал
   */
  function stopTimer() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
  }

  /* ---- Модальное окно подтверждения ---- */

  var pendingEvent = null;

  function showConfirmModal(eventData) {
    pendingEvent = eventData;
    elements.modalText.textContent =
      'Установить событие «' + eventData.name + '» на ' +
      formatDate(eventData.date) + '?';
    elements.confirmModal.hidden = false;
  }

  function hideConfirmModal() {
    elements.confirmModal.hidden = true;
    pendingEvent = null;
  }

  function confirmEvent() {
    if (pendingEvent) {
      applyEvent(pendingEvent.name, pendingEvent.date, pendingEvent.presetId);
    }
    hideConfirmModal();
  }

  /* ---- Обработчики событий ---- */

  function onPresetChange() {
    var presetId = getSelectedPreset();
    updateDetailsForm(presetId);
  }

  function onApplyClick() {
    var eventData = collectEventData();
    if (!eventData) return;

    /* Если событие уже выбрано — спрашиваем подтверждение */
    if (state.eventDate) {
      showConfirmModal(eventData);
    } else {
      applyEvent(eventData.name, eventData.date, eventData.presetId);
    }
  }

  function onModalCancel() {
    hideConfirmModal();
  }

  function onModalConfirm() {
    confirmEvent();
  }

  /* Закрытие модалки по клику на фон */
  function onModalOverlayClick(e) {
    if (e.target === elements.confirmModal) {
      hideConfirmModal();
    }
  }

  /* Закрытие модалки по Escape */
  function onKeyDown(e) {
    if (e.key === 'Escape' && !elements.confirmModal.hidden) {
      hideConfirmModal();
    }
  }

  /**
   * Привязать все обработчики
   */
  function bindEvents() {
    elements.applyBtn.addEventListener('click', onApplyClick);
    elements.modalCancel.addEventListener('click', onModalCancel);
    elements.modalConfirm.addEventListener('click', onModalConfirm);
    elements.confirmModal.addEventListener('click', onModalOverlayClick);
    document.addEventListener('keydown', onKeyDown);

    for (var i = 0; i < elements.presetInputs.length; i++) {
      elements.presetInputs[i].addEventListener('change', onPresetChange);
    }
  }

  /**
   * Точка входа — инициализация приложения
   */
  function init() {
    cacheElements();
    bindEvents();
    renderDailyBlocks();

    /* Загрузить сохранённое событие или показать подсказку */
    if (loadFromStorage()) {
      elements.eventName.textContent = state.eventName;
      elements.eventDate.textContent = formatDate(state.eventDate);
      updateCountdown();
      startTimer();
    }
  }

  /* Запуск после загрузки DOM */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
