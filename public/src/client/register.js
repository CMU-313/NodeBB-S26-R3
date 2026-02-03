'use strict';


define('forum/register', [
	'translator', 'slugify', 'api', 'bootbox', 'forum/login', 'zxcvbn', 'jquery-form',
], function (translator, slugify, api, bootbox, Login, zxcvbn) {
	const Register = {};
	let validationError = false;
	const successIcon = '';

	Register.init = function () {
		const username = $('#username');
		const password = $('#password');
		const password_confirm = $('#password-confirm');
		const register = $('#register');

		handleLanguageOverride();

		$('#content #noscript').val('false');

		const query = utils.params();
		if (query.token) {
			$('#token').val(query.token);
		}

		// Update the "others can mention you via" text
		username.on('keyup', function () {
			$('#yourUsername').text(this.value.length > 0 ? slugify(this.value) : 'username');
		});

		username.on('blur', function () {
			if (username.val().length) {
				validateUsername(username.val());
			}
		});

		password.on('blur', function () {
			if (password.val().length) {
				validatePassword(password.val(), password_confirm.val());
			}
		});

		password_confirm.on('blur', function () {
			if (password_confirm.val().length) {
				validatePasswordConfirm(password.val(), password_confirm.val());
			}
		});

		function validateForm(callback) {
			validationError = false;
			$('[aria-invalid="true"]').removeAttr('aria-invalid');

			validatePassword(password.val(), password_confirm.val());
			validatePasswordConfirm(password.val(), password_confirm.val());
			validateUsername(username.val(), callback);
		}

		// Guard against caps lock
		Login.capsLockCheck(document.querySelector('#password'), document.querySelector('#caps-lock-warning'));

		register.on('click', function (e) {
			const registerBtn = $(this);
			const errorEl = $('#register-error-notify');

			errorEl.addClass('hidden');
			e.preventDefault();
			validateForm(function () {
				if (validationError) {
					return;
				}

				registerBtn.addClass('disabled');

				registerBtn.parents('form').ajaxSubmit({
					headers: {
						'x-csrf-token': config.csrf_token,
					},
					success: function (data) {
						registerBtn.removeClass('disabled');
						if (!data) {
							return;
						}
						if (data.next) {
							const pathname = utils.urlToLocation(data.next).pathname;

							const params = utils.params({ url: data.next });
							params.registered = true;
							const qs = $.param(params);

							window.location.href = pathname + '?' + qs;
						} else if (data.message) {
							translator.translate(data.message, function (msg) {
								bootbox.alert(msg);
								ajaxify.go('/');
							});
						}
					},
					error: function (data) {
						translator.translate(data.responseText, config.defaultLang, function (translated) {
							if (data.status === 403 && data.responseText === 'Forbidden') {
								window.location.href = config.relative_path + '/register?error=csrf-invalid';
							} else {
								errorEl.find('p').text(translated);
								errorEl.removeClass('hidden');
								registerBtn.removeClass('disabled');
							}
						});
					},
				});
			});
		});

		// Set initial focus
		$('#username').trigger('focus');
	};

		function validateUsername(username, callback) {
			callback = callback || function () {};

			const username_notify = $('#username-notify');
			const usernameInput = $('#username');
			username_notify.empty();

			const userslug = slugify(username);

			if (
				username.length < ajaxify.data.minimumUsernameLength ||
				userslug.length < ajaxify.data.minimumUsernameLength
			) {
				showError(usernameInput, username_notify, '[[error:username-too-short]]');
				callback();
				return;
			}

			if (username.length > ajaxify.data.maximumUsernameLength) {
				showError(usernameInput, username_notify, '[[error:username-too-long]]');
				callback();
				return;
			}

			if (!utils.isUserNameValid(username) || !userslug) {
				showError(usernameInput, username_notify, '[[error:invalid-username]]');
				callback();
				return;
			}

			Promise.allSettled([
				api.head(`/users/bySlug/${userslug}`, {}),
				api.head(`/groups/${username}`, {}),
			]).then((results) => {
				if (results.every(r => r.status === 'rejected')) {
					showSuccess(usernameInput, username_notify, successIcon);
					callback();
					return;
				}

				// ---------- username taken ----------
				validationError = true;
				usernameInput.attr('aria-invalid', 'true');

				const maxLen = ajaxify.data.maximumUsernameLength || 16;
				let suggested = `${userslug}1`;
				if (suggested.length > maxLen) {
					suggested = suggested.slice(0, maxLen);
				}

				translator.translate('[[error:username-taken]]', function (takenMsg) {
					translator.translate(
						`[[error:username-suggestion, ${suggested}]]`,
						function (suggestMsg) {
							username_notify.html(
								`${takenMsg} &nbsp; <a href="#" class="username-suggestion">${suggestMsg}</a>`
							);

							username_notify.parent()
								.removeClass('register-success')
								.addClass('register-danger');

							username_notify.show();

							username_notify
								.off('click.usernameSuggestion')
								.on('click.usernameSuggestion', 'a.username-suggestion', function (e) {
									e.preventDefault();
									usernameInput.val(suggested);
									$('#yourUsername').text(slugify(suggested));
									validateUsername(suggested);
								});

							callback();
						}
					);
				});
			});
		}


		function validatePassword(password, password_confirm) {
			const passwordInput = $('#password');
			const password_notify = $('#password-notify');
			const password_confirm_notify = $('#password-confirm-notify');
			password_notify.text('');
			password_confirm_notify.text('');
			try {
				utils.assertPasswordValidity(password, zxcvbn);

				if (password === $('#username').val()) {
					throw new Error('[[user:password-same-as-username]]');
				}

				showSuccess(passwordInput, password_notify, successIcon);
			} catch (err) {
				showError(passwordInput, password_notify, err.message);
			}

			if (password !== password_confirm && password_confirm !== '') {
				showError(passwordInput, password_confirm_notify, '[[user:change-password-error-match]]');
			}
		}

		function validatePasswordConfirm(password, password_confirm) {
			const passwordConfirmInput = $('#password-confirm');
			const password_notify = $('#password-notify');
			const password_confirm_notify = $('#password-confirm-notify');
			password_confirm_notify.text('');
			if (!password || password_notify.hasClass('alert-error')) {
				return;
			}

			if (password !== password_confirm) {
				showError(passwordConfirmInput, password_confirm_notify, '[[user:change-password-error-match]]');
			} else {
				showSuccess(passwordConfirmInput, password_confirm_notify, successIcon);
			}
		}

	function showError(input, element, msg) {
		translator.translate(msg, function (msg) {
			input.attr('aria-invalid', 'true');
			element.html(msg);
			element.parent()
				.removeClass('register-success')
				.addClass('register-danger');
			element.show();
		});
		validationError = true;
	}

	function showSuccess(input, element, msg) {
		translator.translate(msg, function (msg) {
			input.removeAttr('aria-invalid');
			element.html(msg);
			element.parent()
				.removeClass('register-danger')
				.addClass('register-success');
			element.show();
		});
	}

	function handleLanguageOverride() {
		if (!app.user.uid && config.defaultLang !== config.userLang) {
			const formEl = $('[component="register/local"]');
			const langEl = $('<input type="hidden" name="userLang" value="' + config.userLang + '" />');

			formEl.append(langEl);
		}
	}

	return Register;
});
