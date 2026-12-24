<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('code'); section>
<#if section = "header">
  ${msg("emailCodeTitle")}
<#elseif section = "form">
  <p id="lms-code-sent">${msg("emailCodeSentTo")} <strong>${emailCodeAddress}</strong>.</p>
  <form id="lms-code-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post" novalidate="novalidate">
    <@field.input name="code" label=msg("emailCodeLabel") autocomplete="one-time-code" autofocus=true />
    <#include "portal-style.ftl">
    <@buttons.actionGroup>
      <@buttons.button name="login" id="kc-login" label="doLogIn" />
    </@buttons.actionGroup>
  </form>
  <form id="lms-code-more" action="${url.loginAction}" method="post"
        data-remaining="${secondsLeft?c}" data-validity="${validitySeconds?c}">
    <span id="lms-expiry" data-expires="${msg('emailCodeCountdown')}" data-expired="${msg('emailCodeEnded')}"></span>
    <button type="submit" name="resend" id="lms-resend" data-wait="${msg('emailCodeWait')}">${msg("emailCodeResend")}</button>
    <button type="submit" name="changeEmail" id="lms-change-email"><span aria-hidden="true">‹</span> ${msg("emailCodeChange")}</button>
  </form>
  <#if showPassword>
  <form id="lms-code-password" action="${url.loginAction}" method="post">
    <@buttons.button name="usePassword" id="lms-use-password" label="emailCodeUsePassword" type="link" fullWidth=false />
  </form>
  <p id="lms-code-nothing">${msg("emailCodeNothing")}</p>
  </#if>
</#if>
</@layout.registrationLayout>
