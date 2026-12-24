<#ftl output_format="plainText">
${msg("emailCodeIntro")} ${realmName}.

${code}
${msg("emailCodeIs")}

${msg("emailCodeExpires", minutes)}
${msg("emailCodeRenew")}

${msg("emailCodeAutomated")}
${msg("emailCodeFor", user.email, realmName)}
${msg("emailCodeIgnore")}
