<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<#-- Good news floats above the card and goes away by itself (open-lms.css). Keycloak draws the rest. -->
<#assign sentAgain = message?has_content && message.type = "success">
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('code') && !sentAgain; section>
<#if section = "header">
  ${msg("emailCodeTitle")}
<#elseif section = "form">
  <#if sentAgain>
    <p id="lms-code-again" class="kc-feedback-text" role="status"><span class="${properties.kcFeedbackSuccessIcon!}" aria-hidden="true"></span>${message.summary}</p>
  </#if>
  <#-- The address is itself the way to another one. Someone already known cannot change it. -->
  <#assign sent = msg("emailCodeSentTo", "|")?split("|")>
  <p id="lms-code-sent">${sent[0]}<#if knownPerson!false>${emailCodeAddress}<#else><button type="submit" form="lms-code-more" name="changeEmail" value="true" id="lms-change-email" aria-label="${msg("emailCodeChange", emailCodeAddress)}">${emailCodeAddress}</button></#if>${sent[1]}</p>
  <#assign box><@field.input name="code" label=msg("emailCodeLabel") autocomplete="one-time-code" autofocus=true /></#assign>
  <#-- Keycloak's field takes no placeholder of its own, so it is added to what the field drew. The field
  has the focus from the start, so what it points at is read out for sure. -->
  <#if box?is_markup_output>
    <#assign more = sentAgain?then("<input aria-describedby='lms-code-again' ", "<input ")>
    <#assign box = box?markup_string?replace("<input ", more + "placeholder='000000' ", "f")?no_esc>
  </#if>
  <form id="lms-code-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post" novalidate="novalidate">
    ${box}
    <@buttons.actionGroup>
      <@buttons.button name="login" id="kc-login" label="doLogIn" />
    </@buttons.actionGroup>
  </form>
  <form id="lms-code-more" action="${url.loginAction}" method="post">
    <@buttons.button name="resend" id="lms-resend" label="emailCodeResend" type="link" fullWidth=false />
    <@buttons.button name="usePassword" id="lms-use-password" label="emailCodeUsePassword" type="link" fullWidth=false />
  </form>
  <#-- After a second code: whoever still has none needs to know where else to look. -->
  <#if sentAgain>
    <p id="lms-code-nothing">${msg("emailCodeNothing")}</p>
  </#if>
</#if>
</@layout.registrationLayout>
